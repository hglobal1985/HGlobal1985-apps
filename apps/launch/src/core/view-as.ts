import { NO_LEGAL_NAME } from "../contract/members-courses.ts";
import { lookupCenterLabels, lookupDisplayName, lookupLegalNames, lookupSharerRank, staffSearch, centerKey } from "../central.ts";
import type { Env } from "../d1.ts";
import { type Session, fail, ranks } from "./base.ts";

/**
 * 檢視身份（杜杜龍 2026-12-12）：超級管理員指定一位會員，用「他的身份」看畫面，確認他看到什麼、哪些功能被鎖。
 * - 只有真正登入的人是中央的超級管理員才可以；請求帶 x-view-as：會員編號。**只能讀（GET）**，任何寫入一律擋下。
 * - 身份怎麼組：獎銜、中心、姓名用服務金鑰向會員中心查（只放記憶體）；職務用超級管理員的「有職務的人」名單。
 *   組出來的是「示範身份」（kind = demo、帶獎銜代碼），所以**需要會員本人 Token 才拿得到的東西看不到**（會員資料表單、他自己選的徽章樣式）。
 *   例外：他的團隊名單（team/me、team/members）用超級管理員本人的 Token 帶 as_member_id 代看（串接指令 2026-12-12.3，第 78 項），token 放在 viewAs.token。
 * - 不保存任何東西、不寫日誌；被檢視的會員不會收到通知，也不會留下任何紀錄（學習進度、點擊次數都不會變）。
 */
export const VIEW_AS_HEADER = "x-view-as";
/** 只指定獎銜時，示範會員的編號開頭（不會和真的會員編號撞到）。 */
export const VIEW_AS_RANK_SUB = "viewas-rank.";
export const VIEW_AS_READONLY = "目前是「檢視身份」模式，只能看、不能修改。要操作請先按「結束檢視」。";

export async function viewAsSession(env: Env, real: Session, target: string): Promise<Session> {
  if (real.kind !== "central" || !real.roles.includes("super_admin")) return fail(403, "forbidden", "只有超級管理員可以使用「檢視身份」");
  // 只指定獎銜、不指定會員（杜杜龍 2026-12-16）：x-view-as＝rank:獎銜代碼，組一位「示範會員」，沒有中心、沒有職務，看這個獎銜的人看到什麼。
  const rankOnly = /^rank:([A-Za-z0-9_]{1,60})$/.exec(target);
  if (rankOnly) {
    const code = rankOnly[1]!;
    if (!(await ranks(env.DB)).has(code)) return fail(400, "invalid_rank", "沒有這個獎銜");
    return { kind: "demo", viewAs: { by: real.sub, token: real.token }, sub: `${VIEW_AS_RANK_SUB}${code}`, name: "示範會員", rankCode: code, role: "student", roles: [], hglobal: true, center: null };
  }
  if (!/^[\w.-]{1,80}$/.test(target)) return fail(400, "invalid_member", "會員編號格式不對");
  if (target === real.sub) return real;
  const secret = env.CENTRAL_SERVICE_SECRET;
  const [rank, centers, legal, shown, staff, prof] = await Promise.all([
    lookupSharerRank(secret, target).catch(() => null),
    lookupCenterLabels(secret, [target]).catch(() => new Map<string, string>()),
    lookupLegalNames(secret, [target]).catch(() => new Map<string, string>()),
    lookupDisplayName(secret, target).catch(() => ""),
    staffSearch(real.token).catch(() => null),
    env.DB.prepare("SELECT name FROM member_profiles WHERE sub = ?").bind(target).first<{ name: string }>().catch(() => null),
  ]);
  const roles = staff?.members.find((m) => m.memberId === target)?.roles ?? [];
  const center = (centers.get(target) ?? "").trim();
  const name = legal.get(target) || prof?.name || (shown ? NO_LEGAL_NAME : ""); // 只用本名（杜杜龍 2026-12-12）；暱稱只用來判斷「有這位會員」
  // 查不到任何資料＝不是這款 App 的會員（或編號打錯）：不組出空白身份。
  if (!name && !rank && !center && !roles.length) return fail(404, "member_not_found", "找不到這位會員（他可能還沒有登入過行動大學）");
  return {
    kind: "demo",
    viewAs: { by: real.sub, token: real.token },
    sub: target,
    name: name || "會員",
    rankCode: rank?.rankCode ?? "none",
    role: roles.includes("super_admin") || roles.includes("secretary") ? "admin" : "student",
    roles,
    hglobal: !!center, // 有核准的寰宇中心＝已驗證的寰宇會員（會員中心的中心欄位只有寰宇中心才會核准）
    center: center ? { key: centerKey(center), label: center } : null,
  };
}
