/** 第一次填資料：填到一半的內容存在這支手機七天，一人一份。這裡只有計算，畫面在 page.tsx（測試看 tests/join.test.ts）。 */
import type { FormField, FormView, Identity, ProfileView } from "@shared/id-api.ts";
import { asPerson, hasValue, type Values } from "../inputs/values.ts";

export type Draft = { identity: Identity | null; values: Values };
/** 從邀請帶來的（me/invited 的 fill）。 */
export type Fill = { identity?: Identity; fields: Values };
const DAYS = 7;
export const draftKey = (member: string): string => `hg:join-draft:${member}`;
export const packDraft = (d: Draft, now: number): string => JSON.stringify({ at: now, ...d });
export function readDraft(json: string | null, now: number): Draft | null {
  try {
    const x = JSON.parse(json ?? "null") as (Draft & { at: number }) | null;
    return x && now - x.at < DAYS * 86_400_000 && x.values && typeof x.values === "object" ? { identity: x.identity ?? null, values: x.values } : null;
  } catch {
    return null;
  }
}

const needOf = (form: FormView, identity: Identity | null): string[] => form.identities.find((x) => x.value === identity)?.required ?? ["legal_name"];
/** 第一次只問這種身分必填的（清單在會員中心，這裡不寫死）；名字放最上面自己畫。 */
export const askedFields = (form: FormView, identity: Identity | null): FormField[] => form.fields.filter((f) => f.key !== "legal_name" && needOf(form, identity).includes(f.key));

const filled = (v: Values): Values => Object.fromEntries(Object.entries(v).filter(([, x]) => hasValue(x)));
/** 一開始放什麼，越後面的越優先：系統先放寰宇（大部分的人不用改）→ 邀請他的人帶來的 → 他以前填過的 → 上次填到一半的。 */
export function firstValues(form: FormView, profile: ProfileView, draft: Draft | null, invite: Fill | null): Draft {
  const ours = form.systems.find((s) => s.ours);
  return {
    identity: draft?.identity ?? profile.identity ?? invite?.identity ?? null,
    values: {
      ...(ours ? { education_system: { id: ours.id, text: ours.name } } : {}), ...filled(invite?.fields ?? {}),
      ...filled(Object.fromEntries(Object.entries(profile.fields).map(([k, f]) => [k, f.value]))), ...filled(draft?.values ?? {}),
    },
  };
}
/** 別的系統沒有寰宇的中心。 */
function awayFrom(form: FormView, values: Values): boolean {
  const s = asPerson(values.education_system);
  return hasValue(s) && !form.systems.find((x) => x.id === s!.id)?.ours && s!.text !== form.answers.unknown;
}
/** 還沒填的。waiting＝已經送出、還在等人審核的欄位，算填了。 */
export const lacking = (form: FormView, d: Draft, waiting: readonly string[] = []): string[] => [
  ...(d.identity ? [] : ["identity"]),
  ...needOf(form, d.identity).filter((k) => !hasValue(d.values[k]) && !waiting.includes(k) && !(k === "education_center" && awayFrom(form, d.values))),
];
/** 送給會員中心的：這種身分問到的，加上邀請帶來的那幾樣；沒有值的不送（送空的＝清掉）。 */
export function payload(form: FormView, d: Draft): { identity: Identity; fields: Values } {
  const keys = ["legal_name", ...askedFields(form, d.identity).map((f) => f.key), "app_referral", "app_referral_detail", ...(d.identity === "business" ? ["after_meeting_group"] : [])];
  const away = awayFrom(form, d.values) && !(form.branches ?? []).some((u) => u.id === asPerson(d.values.education_center)?.id && u.system === asPerson(d.values.education_system)?.id);
  return { identity: d.identity!, fields: Object.fromEntries(keys.filter((k) => hasValue(d.values[k]) && !(away && k === "education_center")).map((k) => [k, d.values[k]!])) };
}
