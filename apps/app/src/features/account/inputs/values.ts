/** 填表單時手上的值（純計算，畫面和測試共用）。 */
import type { EditValue, FormView } from "@shared/id-api.ts";

export type Values = Record<string, EditValue>;
export type PersonValue = { id: string | null; text: string | null };
export const asPerson = (v: EditValue | undefined): PersonValue | null => (v && typeof v === "object" && !Array.isArray(v) ? v : null);
export const asText = (v: EditValue | undefined): string => (typeof v === "string" ? v : "");
/** 有沒有填。 */
export const hasValue = (v: EditValue | undefined): boolean => (Array.isArray(v) ? v.length > 0 : v && typeof v === "object" ? !!(v.id || v.text?.trim()) : !!v?.trim());
/** 這個系統是不是寰宇；別的系統沒有寰宇的中心，不用選。 */
export const isOurs = (form: FormView, v: PersonValue | null): boolean => !v || v.text === form.answers.unknown || !!form.systems.find((s) => s.id === v.id)?.ours;
