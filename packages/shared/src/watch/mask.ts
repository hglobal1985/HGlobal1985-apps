/**
 * 還不能看的課，封面上那一塊寫什麼（規則：docs/old-rules/registration-access.md）。
 * App（features/play/course/join.tsx）和伺服器先畫的第一個畫面用同一份。
 */
import type { CourseCard } from "../content.ts";
import { GATE_TEXT, type GateWhy } from "../gate.ts";
import { inOurSystem, KIND_LABEL, type MemberKind, type Viewer } from "../member.ts";
import { priceText } from "../text.ts";

/** 可以按報名的：已經登入、只差報名（獎銜、身分不合的不放按鈕，杜杜龍 2026-12-27）；還沒登入的先請他登入。 */
export const canAsk = ({ gate: { why, text } }: Pick<CourseCard, "gate">): boolean => why === "enroll" || (why === "login" && text !== GATE_TEXT.login);
/** 要報名的課一律「報名後才能觀看」；身分、獎銜不合、還沒登入的寫真正的原因。 */
export function maskTitle(x: Pick<CourseCard, "gate" | "needsEnroll">): string {
  if (x.gate.why === "pending") return "審核通過後才能觀看";
  if (x.needsEnroll && x.gate.why === "rank") return x.gate.text.replace("才能觀看", "才能報名");
  return x.needsEnroll && canAsk(x) ? "報名後才能觀看" : x.gate.text;
}
/** 一列膠囊：費用、誰可以報名、報名以後會怎樣。 */
export function maskTerms(x: CourseCard): string[] {
  if (!x.needsEnroll || x.gate.why === "busy") return [];
  const who = x.inviteOnly ? "邀請制" : x.rank ? `限${x.rank.name}以上${x.presidentOk ? "或會長" : ""}` : "所有會員可報名";
  return x.priceTba ? ["費用公布後開放", who] : [priceText(x.price), who, x.needsReview ? "審核後開通" : "有更新會通知"].filter(Boolean);
}

/** 看不到的時候可以怎麼辦（杜杜龍 2026-12-29：每一個「不能看」都要附解決的方法）：說明、一顆按鈕、按鈕去的地方在哪一頁。 */
export type Solve = { say: string; key?: { label: string; href: string }; where?: string };
const PROFILE = "/me/settings/profile";
const at = (open: string, label: string) => ({ href: `${PROFILE}?open=${open}`, where: `我的 › 設定 › 基本資料 › ${label}` });
/**
 * kinds＝這份內容開給哪幾種身分（不知道就不給）。報名、審核中、請先登入的，畫面上本來就有對的按鈕，不從這裡來。
 * 說明一定要照他真正的情形：正在等審核的不叫他再改一次；別的系統的事業經營者改身分也沒有用，直接說明。
 */
export function solveShut(v: Pick<Viewer, "kind" | "rankName" | "center" | "system" | "waiting"> | null, why: GateWhy | null, kinds?: readonly MemberKind[]): Solve | null {
  if (why === "link") return { say: "請分享給你的人，再傳一次連結給你。", key: { label: "去找別的課", href: "/find" } };
  if (!v || !why || !["audience", "partner", "center", "rank"].includes(why)) return null;
  const who = at("who", "我是哪一種");
  const wait = (what: string): Solve => ({ say: `你的${what}已經送出，正在等中心審核，通過就能看。`, key: { label: "看審核進度", href: PROFILE }, where: "我的 › 設定 › 基本資料" });
  if (why === "rank") {
    if (v.waiting.includes("rank")) return wait("獎銜");
    const my = at("rank", "獎銜");
    return { say: `${v.rankName ? `你現在的獎銜是${v.rankName}。` : "你現在還沒有獎銜。"}已經升級的話，更新獎銜、審核通過就能看。`, key: { label: "更新我的獎銜", href: my.href }, where: my.where };
  }
  if (v.waiting.includes("center")) return wait("中心");
  if (why === "center") {
    const my = at("education_center", "中心");
    return { say: "先選好你的中心，審核通過就能看。", key: { label: "選我的中心", href: my.href }, where: my.where };
  }
  const now = `你現在的身分是「${KIND_LABEL[v.kind]}」。`;
  const to = why === "partner" ? (["partner"] as const) : (kinds ?? (["partner"] as const));
  if (to.includes("partner") && v.kind !== "partner") {
    if (v.system && !inOurSystem(v)) return { say: `你登記的是「${v.system}」系統，這份內容只給寰宇系統的事業經營者。` };
    const also = to.includes("consumer") && v.kind === "outsider" ? "有安麗會員資格的，也可以改成「安麗會員消費者」。" : "";
    return { say: `${now}如果你有在經營安麗，把身分改成「安麗事業經營者」，中心審核通過就能看。${also}`, key: { label: "去修改我的身分", href: who.href }, where: who.where };
  }
  if (to.includes("consumer") && v.kind === "outsider") return { say: `${now}有安麗會員資格的，把身分改成「安麗會員消費者」，通過後就能看。`, key: { label: "去修改我的身分", href: who.href }, where: who.where };
  return { say: `${now}想看的話，請找你的上手或中心幫忙。` };
}
