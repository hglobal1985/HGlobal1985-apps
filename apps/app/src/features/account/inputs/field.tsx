/** 一個欄位的輸入：照伺服器說的種類畫（有哪些欄位、說明、最多幾個字都在會員中心後台設定）。 */
import { Field, Select } from "@kit/ui";
import type { EditValue, FormField, FormView, NamePerson, UplineKind } from "@shared/id-api.ts";
import { BirthdayInput, CenterInput, CountryInput, RankInput, ReferralInput, SystemInput, YearInput } from "./choose.tsx";
import { PersonInput } from "./person.tsx";
import { TagsInput, WordInput } from "./tags.tsx";
import { asPerson, asText, hasValue, type PersonValue, type Values } from "./values.ts";

/** 上手那幾欄 → 找人時要找哪一種。 */
export const UPLINE_OF: Record<string, UplineKind> = { referrer: "referrer", upline_platinum: "platinum", upline_diamond: "diamond", upline_crown_ambassador: "crown", after_meeting_group: "meeting" };

export type FieldInputProps = {
  f: FormField;
  form: FormView;
  values: Values;
  onChange: (key: string, v: EditValue) => void;
  error?: string | null;
  same?: NamePerson[];
  /** 名稱後面加字（選填、必填）。 */
  note?: string;
};
export function FieldInput({ f, form, values, onChange, error, same, note }: FieldInputProps) {
  const v = values[f.key];
  const set = (x: EditValue) => onChange(f.key, x);
  const x = { label: note ? `${f.label}（${note}）` : f.label, hint: f.help ?? undefined, error };
  if (f.type === "person") return <PersonInput {...x} kind={UPLINE_OF[f.key]} value={asPerson(v)} onChange={set} same={same} max={f.max ?? 50} answers={answersOf(f.key, form, values)} />;
  if (f.type === "system") return <SystemInput {...x} form={form} value={asPerson(v)} onChange={set} />;
  if (f.type === "center") return <CenterInput {...x} form={form} system={asPerson(values.education_system)} value={asPerson(v)} onChange={set} />;
  if (f.type === "rank") return <RankInput {...x} form={form} value={asText(v) || null} onChange={set} />;
  if (f.type === "tags") return <TagsInput {...x} value={Array.isArray(v) ? v : []} onChange={set} pool={f.pool} items={f.items} max={f.max} />;
  if (f.type === "country") return <CountryInput {...x} form={form} value={asText(v) || null} onChange={set} />;
  if (f.key === "join_date") return <YearInput {...x} value={asText(v) || null} onChange={set} />;
  if (f.type === "date") return <BirthdayInput {...x} value={asText(v) || null} onChange={set} />;
  if (f.key === "app_referral")
    return (
      <ReferralInput
        {...x}
        form={form}
        value={asText(v) || null}
        onChange={(k) => {
          set(k);
          // 換了來源，剛剛寫的「是誰、哪一個群組」就不對了
          onChange("app_referral_detail", null);
        }}
      />
    );
  if (f.key === "app_referral_detail") {
    // 選了「朋友介紹」「Line群組」才接著問
    const ask = form.referrals.find((o) => o.value === asText(values.app_referral))?.detail;
    return ask ? <WordInput {...x} label={note ? `${ask.label}（${note}）` : ask.label} value={asText(v)} onChange={set} pool={ask.pool} max={f.max} /> : null;
  }
  if (f.pool && f.type === "text") return <WordInput {...x} value={asText(v)} onChange={set} pool={f.pool} max={f.max} />;
  if (f.options) return <Select {...x} value={asText(v) || null} options={f.options.map((o) => ({ key: o.value, label: o.label }))} onChange={set} onClear={() => set(null)} />;
  const kind = f.type === "email" ? "email" : f.type === "phone" ? "tel" : f.type === "url" ? "url" : "text";
  return <Field {...x} kind={kind} value={asText(v)} onChange={set} multiline={f.type === "textarea"} rows={5} max={f.max ?? undefined} clearable={f.type !== "textarea"} />;
}

/** 上手除了名字還可以選的答案。上手鑽石常常和上手白金同一位，一鍵帶過來。 */
function answersOf(key: string, form: FormView, values: Values): { label: string; value: PersonValue }[] {
  const { none, unknown } = form.answers;
  const list = [none, unknown].map((t) => ({ label: t, value: { id: null, text: t } }));
  const up = asPerson(values.upline_platinum);
  const same = key === "upline_diamond" && up && hasValue(up) && ![none, unknown].includes(up.text ?? "") ? [{ label: "和上手白金同一位", value: up }] : [];
  return [...same, ...list, ...(key === "after_meeting_group" ? [{ label: "不固定", value: { id: null, text: "不固定" } }] : [])];
}
