/**
 * 選一個人（上手、推薦人、會後會小組）：打字就在下面跳出人選，點一下填好；找不到就照打的字先記著，他以後註冊會自動接上。
 * 值是 { id, text }：id＝選到的人；只打字沒有選是 null。
 */
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, Field, Icon, Press, Text } from "@kit/ui";
import type { NamePerson, Suggestion, UplineKind } from "@shared/id-api.ts";
import { idGet } from "../data.ts";
import type { PersonValue } from "./values.ts";

export type PersonInputProps = {
  label: string;
  value: PersonValue | null;
  onChange: (v: PersonValue | null) => void;
  /** 找哪一種人：any＝誰都可以。 */
  kind?: UplineKind | "any";
  hint?: string;
  error?: string | null;
  placeholder?: string;
  /** 不是名字的答案（不知道、無）：一顆一顆放在下面。 */
  answers?: { label: string; value: PersonValue }[];
  /** 伺服器說有好幾位同名：請他選。 */
  same?: NamePerson[];
  max?: number;
};
/** 停下來不打了才去找，不要每一個字都問一次。 */
export function useLater<T>(value: T, ms = 300): T {
  const [now, setNow] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setNow(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return now;
}

export function PersonInput({ label, value, onChange, kind = "any", hint, error, placeholder = "打名字找人", answers = [], same, max = 50 }: PersonInputProps) {
  const { c, look, sz, sp } = useTheme();
  const text = value?.text ?? "";
  const picked = !!value?.id;
  const answered = answers.some((a) => a.value.text === text);
  const word = useLater(text.trim());
  const ask = !picked && !answered && word.length > 0 && !same?.length;
  const { data } = useApi<{ list: Suggestion[] }>(ask ? idGet("people/suggest", { text: word, kind, limit: 10 }) : null, { fresh: 300, keep: true });
  const list: (NamePerson & { avatar?: string | null; close?: true })[] = same?.length ? same : ask ? (data?.list ?? []) : [];
  const close = !same?.length && list.some((x) => x.close);
  if (picked)
    return (
      <View style={{ gap: sp(6) }}>
        <Text variant="callout" bold>
          {label}
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(50), paddingLeft: sp(14), borderRadius: look.field.radius, borderWidth: 2, borderColor: c.accent, backgroundColor: c.accentSoft }}>
          <Icon name="checkmark-circle" size={22} color={c.accentText} />
          <Text bold style={{ flex: 1, paddingVertical: sp(10) }}>
            {text}
          </Text>
          <Press label={`${label}換一位`} onPress={() => onChange(null)} style={{ minHeight: sz(48), minWidth: sz(48), alignItems: "center", justifyContent: "center" }}>
            <Icon name="close-circle" size={22} color={c.textMuted} />
          </Press>
        </View>
        {error ? (
          <Text variant="caption" tone="danger" role="alert">
            {error}
          </Text>
        ) : null}
      </View>
    );
  return (
    <View style={{ gap: sp(8) }}>
      <Field label={label} value={answered ? "" : text} onChange={(t) => onChange(t ? { id: null, text: t } : null)} placeholder={answered ? text : placeholder} max={max} clearable hint={hint} error={error} />
      {list.length ? (
        <View style={{ gap: sp(6) }}>
          <Text variant="caption" tone={same?.length ? "danger" : "muted"}>
            {same?.length ? "有好幾位同名，請選是哪一位" : close ? "你是指這位嗎？點一下就填好" : "點一下就填好"}
          </Text>
          <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: sp(8), paddingRight: sp(12) }}>
            {list.map((x) => (
              <Press
                key={x.id}
                label={`選${x.name}`}
                onPress={() => onChange({ id: x.id, text: x.name })}
                style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(54), maxWidth: 260, paddingHorizontal: sp(12), borderRadius: 16, borderWidth: 1, borderColor: c.accent, backgroundColor: c.surface }}
              >
                <Avatar name={x.name} src={x.avatar ?? null} size={34} />
                <View style={{ flexShrink: 1 }}>
                  <Text bold lines={1}>
                    {x.name}
                  </Text>
                  {x.sub ? (
                    <Text variant="caption" tone="muted" lines={1}>
                      {x.sub}
                    </Text>
                  ) : null}
                </View>
              </Press>
            ))}
          </ScrollView>
        </View>
      ) : ask && data && !data.list.length && word === text.trim() ? (
        <Text variant="caption" tone="muted">
          名單裡沒有「{word}」，先照你打的記著；他以後註冊會自動接上
        </Text>
      ) : null}
      {answers.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          {answers.map((a) => {
            const on = a.value.id ? value?.id === a.value.id : a.value.text === text;
            return (
              <Press
                key={a.label}
                role="radio"
                aria-checked={on}
                onPress={() => onChange(on ? null : a.value)}
                style={{ minHeight: sz(42), justifyContent: "center", paddingHorizontal: sp(14), borderRadius: 14, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accent : c.surface }}
              >
                <Text variant="callout" bold style={{ color: on ? c.textOnAccent : c.text }}>
                  {a.label}
                </Text>
              </Press>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
