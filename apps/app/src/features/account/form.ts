/** 欄位清單怎麼看（純計算）：這種身分要填哪些、哪些必填。清單和必填規則都在會員中心，這裡不寫死。 */
import type { FormField, FormView, Identity } from "@shared/id-api.ts";

/** 這種身分要填的欄位，照順序。 */
export const fieldsFor = (form: FormView, identity: Identity | null): FormField[] => form.fields.filter((f) => !f.who || (identity !== null && f.who.includes(identity)));
export const requiredFor = (form: FormView, identity: Identity | null): string[] => form.identities.find((x) => x.value === identity)?.required ?? [];
