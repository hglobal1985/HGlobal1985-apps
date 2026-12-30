/**
 * 還不能看的課，封面上那一塊寫什麼（規則：docs/old-rules/registration-access.md）。
 * App（features/play/course/join.tsx）和伺服器先畫的第一個畫面用同一份。
 */
import type { CourseCard } from "../content.ts";
import { GATE_TEXT, type GateWhy } from "../gate.ts";
import { inOurSystem, type Viewer, WATCH_LABEL, type WatchKind } from "../member.ts";
import { priceText } from "../text.ts";

/** 可以按報名的：已經登入、只差報名（獎銜、身分不合的不放按鈕，杜杜龍 2026-12-27）；還沒登入的先請他登入。 */
export const canAsk = ({ gate: { why, text } }: Pick<CourseCard, "gate">): boolean => why === "enroll" || (why === "login" && text !== GATE_TEXT.login);
/** 要報名的課一律「報名後才能觀看」；身分、獎銜不合、還沒登入的寫真正的原因。 */
export function maskTitle(x: Pick<CourseCard, "gate" | "needsEnroll">): string {
  if (x.gate.why === "pending") return "審核通過後才能觀看";
  if (x.needsEnroll && x.gate.why === "rank") return x.gate.text.replace("才能觀看", "才能報名");
  return x.needsEnroll && canAsk(x) ? "報名後才能觀看" : x.gate.text;
}
/** 一列膠囊：費用、誰可以報名。報名以後會怎樣寫在步驟裡（joinSteps）。 */
export function maskTerms(x: CourseCard): string[] {
  if (!x.needsEnroll || x.gate.why === "busy") return [];
  const who = x.inviteOnly ? "邀請制" : x.rank ? `限${x.rank.name}以上${x.presidentOk ? "或會長" : ""}` : "所有會員可報名";
  return [x.priceTba ? "費用公布後開放" : priceText(x.price), who].filter(Boolean);
}
/** 「王示範等 3 位」；沒有指定審核的人就是總部。 */
const deskText = (desk: readonly string[]): string => (desk.length > 1 ? `${desk[0]}等 ${desk.length} 位` : (desk[0] ?? "寰宇總部"));
/** 要報名、等審核的課走哪三步；按一下就開通的不用寫。desk＝誰審核。 */
export function joinSteps(x: Pick<CourseCard, "gate" | "needsReview" | "priceTba">, desk: readonly string[]): string[] {
  if (x.gate.why === "pending") return ["已經報名", `${deskText(desk)}審核中`, "通過馬上通知你"];
  return x.gate.why === "enroll" && x.needsReview && !x.priceTba ? ["按「免費報名」", `${deskText(desk)}審核`, "通過就能看"] : [];
}

/**
 * 看不到的時候可以怎麼辦（杜杜龍 2026-12-29：每一個「不能看」都要附解決的方法；2026-12-30：越短越好，寫成 1、2、3）。
 * steps＝三步以內，一步十個字左右；沒有辦法解決的才用 say 說明。
 */
export type Solve = { steps: string[]; say?: string; key?: { label: string; href: string } };
const PROFILE = "/me/settings/profile";
const at = (open: string, label: string) => ({ label, href: `${PROFILE}?open=${open}` });
const KIND_PICK = (to: readonly WatchKind[]): string => (to.includes("partner") && to.includes("consumer") ? "選你的安麗身分" : `選「${WATCH_LABEL[to[0]!]}」`);
/**
 * kinds＝這份內容開給哪幾種身分（不知道就不給）；rank＝最低獎銜的名稱（還沒登入的人才需要）。
 * 步驟一定要照他真正的情形：正在等審核的不叫他再改一次；別的系統的事業經營者改身分也沒有用，直接說明。
 */
export function solveShut(v: Pick<Viewer, "kind" | "rankName" | "center" | "system" | "waiting"> | null, why: GateWhy | null, kinds?: readonly WatchKind[], rank?: string): Solve | null {
  if (why === "link") return { steps: ["找分享給你的人", "請他再傳一次連結", "點新的連結就能看"], key: { label: "找別的課", href: "/find" } };
  if (!v) {
    // 登入的按鈕畫面上本來就有；登入以後還要身分或獎銜的，先說清楚。
    if (why !== "login" || !kinds) return null;
    const need = kinds.filter((k) => k !== "guest");
    return rank ? { steps: ["登入或註冊", `獎銜填${rank}以上`, "審核通過就能看"] } : need.length && !need.includes("outsider") ? { steps: ["登入或註冊", KIND_PICK(need), "審核通過就能看"] } : null;
  }
  if (!why || !["audience", "partner", "center", "rank"].includes(why)) return null;
  const wait = (what: string): Solve => ({ steps: [`${what}已經送出`, "中心審核中", "通過就能看"], key: { label: "看審核進度", href: PROFILE } });
  if (why === "rank") return v.waiting.includes("rank") ? wait("獎銜") : { steps: ["按「更新我的獎銜」", "選你現在的獎銜", "審核通過就能看"], key: at("rank", "更新我的獎銜") };
  if (v.waiting.includes("center")) return wait("中心");
  if (why === "center") return { steps: ["按「選我的中心」", "選好送出", "審核通過就能看"], key: at("education_center", "選我的中心") };
  const to = (why === "partner" ? (["partner"] as const) : (kinds ?? (["partner"] as const))).filter((k) => k === "partner" || (k === "consumer" && v.kind === "outsider"));
  if (to.includes("partner") && v.kind !== "partner" && v.system && !inOurSystem(v)) return { steps: [], say: `你登記的是「${v.system}」系統，這裡只給寰宇系統的夥伴。` };
  if (to.length && v.kind !== "partner") return { steps: ["按「改我的身分」", KIND_PICK(to), "審核通過就能看"], key: at("who", "改我的身分") };
  return { steps: [], say: "想看的話，請找你的上手或中心幫忙。" };
}
