/** 從清單選的欄位：系統、中心、獎銜、加入年份、生日、國家、是誰介紹的。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Chips, DateSelect, Field, Select, Text, today } from "@kit/ui";
import type { FormView } from "@shared/id-api.ts";
import type { PersonValue } from "./values.ts";

type Common = { label: string; hint?: string; error?: string | null };
const OTHER = "_other";
/** 這個系統是不是寰宇；別的系統沒有寰宇的中心，不用選。 */
export const isOurs = (form: FormView, v: PersonValue | null): boolean => !v || v.text === form.answers.unknown || !!form.systems.find((s) => s.id === v.id)?.ours;

export function SystemInput({ form, value, onChange, ...x }: Common & { form: FormView; value: PersonValue | null; onChange: (v: PersonValue | null) => void }) {
  const { sp } = useTheme();
  const other = !!value && !value.id && value.text !== form.answers.unknown;
  const key = !value ? null : value.id ?? (other ? OTHER : form.answers.unknown);
  return (
    <View style={{ gap: sp(8) }}>
      <Select
        {...x}
        value={key}
        options={[...form.systems.map((s) => ({ key: s.id, label: s.name })), { key: OTHER, label: "其他系統", sub: "自己填名字" }, { key: form.answers.unknown, label: form.answers.unknown }]}
        onChange={(k) => onChange(k === OTHER ? { id: null, text: "" } : k === form.answers.unknown ? { id: null, text: k } : { id: k, text: form.systems.find((s) => s.id === k)?.name ?? null })}
      />
      {other ? <Field value={value.text ?? ""} onChange={(text) => onChange({ id: null, text })} placeholder="哪一個系統" max={50} autoFocus={!value.text} /> : null}
    </View>
  );
}

export function CenterInput({ form, system, value, onChange, ...x }: Common & { form: FormView; system: PersonValue | null; value: PersonValue | null; onChange: (v: PersonValue | null) => void }) {
  const ours = isOurs(form, system);
  return (
    <Select
      {...x}
      hint={ours ? x.hint : "別的系統沒有寰宇的中心，不用選"}
      disabled={!ours}
      placeholder={ours ? "請選擇" : form.answers.none}
      value={ours && value ? (value.id ?? value.text) : null}
      options={[...form.centers.map((u) => ({ key: u.id, label: u.name })), { key: form.answers.none, label: form.answers.none }, { key: form.answers.unknown, label: form.answers.unknown }]}
      onChange={(k) => onChange(form.centers.some((u) => u.id === k) ? { id: k, text: form.centers.find((u) => u.id === k)!.name } : { id: null, text: k })}
    />
  );
}

export function RankInput({ form, value, onChange, ...x }: Common & { form: FormView; value: string | null; onChange: (v: string | null) => void }) {
  return <Select {...x} value={value} options={form.ranks.map((r) => ({ key: r.code, label: r.name, ...(r.short && r.short !== r.name ? { sub: r.short } : {}) }))} onChange={onChange} />;
}

const FIRST_YEAR = 1959;
/** 加入年份：只問年。存的是完整日期時（以前填的），沒有改就照舊。 */
export function YearInput({ value, onChange, ...x }: Common & { value: string | null; onChange: (v: string | null) => void }) {
  const now = Number(today().slice(0, 4));
  const years = Array.from({ length: now - FIRST_YEAR + 1 }, (_, i) => now - i);
  return <Select {...x} value={value ? value.slice(0, 4) : null} options={years.map((y) => ({ key: String(y), label: `${y} 年`, sub: now === y ? "今年剛加入" : `等級 ${now - y}` }))} onChange={onChange} onClear={() => onChange(null)} />;
}

export function CountryInput({ form, value, onChange, ...x }: Common & { form: FormView; value: string | null; onChange: (v: string | null) => void }) {
  return <Select {...x} value={value} options={form.countries.map((k) => ({ key: k.value, label: k.label }))} onChange={onChange} onClear={() => onChange(null)} />;
}

export const BirthdayInput = ({ value, onChange, label, hint }: Common & { value: string | null; onChange: (v: string | null) => void }) => <DateSelect label={label} hint={hint} value={value} onChange={onChange} clearable start={`${Number(today().slice(0, 4)) - 40}-01-01`} min="1920-01-01" max={today()} />;

/** 上架 App 商店以後才會有人選的兩個。 */
const LATER = new Set(["app_store", "play_store"]);
export function ReferralInput({ form, value, onChange, label, error }: Common & { form: FormView; value: string | null; onChange: (v: string | null) => void }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(6) }}>
      <Chips label={label} value={value} options={form.referrals.map((o) => ({ key: o.value, label: LATER.has(o.value) ? `${o.label}（準備中）` : o.label, off: LATER.has(o.value) }))} onChange={(k) => onChange(k === value ? null : k)} />
      {error ? (
        <Text variant="caption" tone="danger" role="alert">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
