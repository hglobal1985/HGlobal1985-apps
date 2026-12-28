/** 誰可以做什麼：每一條後台路徑的第一句。職務剛從名冊拿的（不是抄本），被拿掉職務的人馬上不能用。 */
import { type Grant, grantable, isHq, isSuper } from "../../../packages/shared/src/member.ts";
import { fail } from "./lib/errors.ts";
import type { Who } from "./lib/changes.ts";
import type { Mine } from "./route.ts";
import { warmUp } from "./roster/handler.ts";

const no = (message: string): never => fail(403, "forbidden", message);
/** 只有超級管理員。 */
export const superOnly = (c: Mine): void => void (isSuper(c.me) || no("只有超級管理員可以做這件事"));
/** 總部：超級管理員、總部祕書。 */
export const hqOnly = (c: Mine): void => void (isHq(c.me) || no("只有總部可以做這件事"));

/** 可以指派職務的人：總部、會長、總編輯。回傳他能給哪些職務、哪幾個中心。 */
export const granter = (c: Mine): Grant => {
  const g = grantable(c.me);
  return g.roles.length ? g : no("只有總部、會長和總編輯可以指派職務");
};

/** 看得到哪些會員：all 全部；不然只看這幾個中心。沒有職務的人什麼都看不到。 */
export type Scope = { all: boolean; units: string[] };
export async function viewScope(c: Mine): Promise<Scope> {
  const { me } = c;
  const { ladder } = await warmUp(c.roster);
  const diamond = ladder.ranks.find((r) => r.code === "Diamond")?.level ?? Infinity;
  // 會長看得到全部寰宇會員；自己是鑽石以上的職務人員也可以（都是只能看，要改另外檢查）
  if (isHq(me) || me.roles.some((r) => r.role === "president") || (me.roles.length > 0 && me.rankLevel >= diamond)) return { all: true, units: [] };
  return { all: false, units: [...new Set(me.roles.flatMap((r) => (r.unit ? [r.unit] : [])))] };
}
export async function mustView(c: Mine): Promise<Scope> {
  const s = await viewScope(c);
  return s.all || s.units.length ? s : no("你沒有可以看的會員");
}
export const inScope = (s: Scope, unit: string | null): boolean => s.all || (!!unit && s.units.includes(unit));

/** 記在紀錄上的「誰做的」。name 給通知用（「某某幫你更新了資料」）。 */
export const self = (c: Mine): Who & { name: string } => ({ by: c.me.id, app: c.app.id, name: c.me.name });
export const str = (v: unknown, max = 200): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const list = (v: unknown, max = 200): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x && x.length <= 200))].slice(0, max) : []);
export const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
/** 救不回來的動作：畫面請他打字輸入 ok，這裡再確認一次有沒有帶。 */
export const sure = (c: Mine): void => void (c.body.ok === "ok" || fail(422, "not_sure", "請先輸入 ok 再按確定"));
