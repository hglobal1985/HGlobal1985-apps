/** 批次修改的純計算：有哪些欄位、打開了哪幾欄、少選什麼、一段一段送（測試看 tests/bulk.test.ts）。 */
import { BULK, type BulkDone, type BulkPlan, type BulkSet, canBulk, canClear } from "@shared/bulk.ts";
import type { EditValue, FormField, FormView, Identity } from "@shared/id-api.ts";
import { asPerson, hasValue, isOurs, type Values } from "../../../account/inputs/values.ts";

/** 打開的那幾欄：set＝改成 value；clear＝清空。沒有在裡面的就是不改。身分的鍵是 identity。 */
export type Row = { mode: "set" | "clear"; value: EditValue };
export type Draft = Readonly<Record<string, Row>>;
export const WHO = "identity";
/** 最常一起改的放前面，其他的收在「其他欄位」。 */
const MAIN = ["education_system", "education_center", "rank", "upline_platinum", "upline_diamond"];
export { canClear };

/** 「我的獎銜」在這裡是別人的，寫「獎銜」。 */
export const nameOf = (f: Pick<FormField, "label">): string => f.label.replace(/^我的/, "");
export function bulkFields(form: FormView, can: (keys: readonly string[]) => boolean): { main: FormField[]; more: FormField[] } {
  const list = form.fields.filter((f) => canBulk(f) && can([f.key]));
  return { main: MAIN.flatMap((k) => list.find((f) => f.key === k) ?? []), more: list.filter((f) => !MAIN.includes(f.key)) };
}
export const whoOf = (d: Draft): Identity | null => (d[WHO]?.value as Identity | null | undefined) ?? null;
/** 選擇器要看的值（選中心時要知道選了哪個系統）。 */
export const valuesOf = (d: Draft): Values => Object.fromEntries(Object.entries(d).flatMap(([k, r]) => (k !== WHO && r.mode === "set" ? [[k, r.value]] : [])));
/** 這一欄現在不能改的原因：換成的身分沒有這一欄、選的系統沒有寰宇的中心。 */
export function offWhy(f: FormField, d: Draft, form: FormView): string | null {
  const who = whoOf(d);
  if (who && f.who && !f.who.includes(who)) return `${form.identities.find((x) => x.value === who)?.label ?? ""}沒有這一欄`;
  if (f.key === "education_center" && !isOurs(form, asPerson(d.education_system?.value)) && !(form.branches ?? []).some((u) => u.system === asPerson(d.education_system?.value)?.id)) return `選的系統沒有中心，會變成「${form.answers.none}」`;
  return null;
}
/** 真的要改的那幾欄（打開了、現在也能改的）。 */
const live = (d: Draft, form: FormView): [FormField, Row][] => form.fields.flatMap((f): [FormField, Row][] => (d[f.key] && !offWhy(f, d, form) ? [[f, d[f.key]!]] : []));
export const setOf = (d: Draft, form: FormView): BulkSet => ({ ...(whoOf(d) ? { identity: whoOf(d)! } : {}), fields: Object.fromEntries(live(d, form).map(([f, r]) => [f.key, r.mode === "clear" ? null : r.value])) });
/** 還不能發布的原因。 */
export function lackOf(d: Draft, form: FormView): string | null {
  if (d[WHO] && !whoOf(d)) return "身分還沒選";
  const rows = live(d, form);
  if (!rows.length && !d[WHO]) return "先打開要改的欄位";
  const lack = rows.find(([, r]) => r.mode === "set" && !hasValue(r.value));
  return lack ? `${nameOf(lack[0])}還沒選` : null;
}

/** 面板標題下面那一行。 */
export function headSay(n: number, plan: BulkPlan | null): string {
  if (!plan) return `選了 ${n} 位`;
  const no = plan.total - plan.ids.length;
  return `選了 ${plan.total} 位，${plan.ids.length ? `會改 ${plan.ids.length} 位` : "沒有人會改到"}${no && plan.ids.length ? `、${no} 位不改` : ""}`;
}
/** 幾位的名字寫成一行：先寫三位。 */
export const namesSay = (x: { n: number; people: readonly { name: string }[] }, most = 3): string => {
  const names = x.people.slice(0, most).map((p) => p.name).join("、");
  return x.n > Math.min(most, x.people.length) && names ? `${names}等 ${x.n} 位` : names;
};
/** 做完那一句（後面接「復原」）。whole＝全部做完了；沒有的話是做到一半停下來。 */
export const doneSay = (done: number, skip: number, whole = true): string => `${whole ? "" : "做到一半停了，"}已改好 ${done} 位${skip ? `，${skip} 位剛剛有變動，沒有改到` : ""}`;

export type Sent = { done: string[]; skip: number; /** 還沒送的。 */ left: string[]; /** 中途停下來的原因。 */ stop: unknown };
/**
 * 一段一段送，全部同一個批號。某一段沒有回答就再送一次（重送不會改第二次）；還是不行就停下來，
 * 回「做到哪裡」，按「接著做」從 left 接下去。
 */
export async function sendAll(ids: readonly string[], post: (ids: string[]) => Promise<BulkDone>, o: { again: (e: unknown) => boolean; rest: () => Promise<unknown>; tick: (done: number) => void; /** 面板關掉了：這一段送完就停。 */ quit?: () => boolean }): Promise<Sent> {
  const out: Sent = { done: [], skip: 0, left: [...ids], stop: null };
  while (out.left.length && !o.quit?.()) {
    const part = out.left.slice(0, BULK.at);
    try {
      const r = await post(part).catch(async (e: unknown) => {
        if (!o.again(e)) throw e;
        await o.rest();
        return post(part);
      });
      out.done.push(...r.done);
      out.skip += part.length - r.done.length;
      out.left = out.left.slice(part.length);
      o.tick(ids.length - out.left.length);
    } catch (e) {
      out.stop = e;
      return out;
    }
  }
  return out;
}
