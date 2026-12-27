/** 有詞庫的欄位：下面列出大家常填的，點一下就用。可以填好幾個的（傳統職業、公司、興趣）打一個按「加入」。 */
import { useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Field, Icon, Press, Text } from "@kit/ui";
import { idGet } from "../data.ts";
import { useLater } from "./person.tsx";

/** 逗號、頓號、換行都算分開。 */
const cut = (s: string): string[] => s.split(/[,，、\n]/).map((x) => x.trim()).filter(Boolean);
export type TagsInputProps = { label: string; value: string[]; onChange: (v: string[]) => void; pool: string | null; items: number | null; max: number | null; hint?: string; error?: string | null };

export function TagsInput({ label, value, onChange, pool, items, max, hint, error }: TagsInputProps) {
  const { c, sz, sp } = useTheme();
  const [text, setText] = useState("");
  const word = useLater(text.trim());
  const full = items !== null && value.length >= items;
  const { data } = useApi<{ list: string[] }>(pool && !full ? idGet("terms/suggest", { pool, text: word }) : null, { fresh: 300, keep: true });
  const more = (data?.list ?? []).filter((t) => !value.includes(t)).slice(0, 12);
  // 打了字沒按「加入」就去按儲存：離開這一格時自動加。但如果是去點下面的建議，剛剛打一半的字就不要。
  const half = useRef({ list: [] as string[], at: 0 });
  const add = (list: string[], from: readonly string[] = value) => {
    setText("");
    onChange([...new Set([...from, ...list])].slice(0, items ?? 50));
  };
  const leave = () => {
    const list = cut(text);
    half.current = { list: list.filter((t) => !value.includes(t)), at: Date.now() };
    if (list.length) add(list);
  };
  const pick = (t: string) => add([t], Date.now() - half.current.at < 800 ? value.filter((x) => !half.current.list.includes(x)) : value);
  return (
    <View style={{ gap: sp(8) }}>
      <Field
        label={label}
        value={text}
        onChange={(t) => (/[,，、\n]/.test(t) ? add(cut(t)) : setText(t))}
        placeholder={full ? `最多 ${items} 個` : value.length ? "再加一個" : "打字，或點下面的"}
        max={max ?? undefined}
        disabled={full}
        hint={hint}
        error={error}
        onEnter={() => add(cut(text))}
        onBlur={leave}
        right={
          text.trim() ? (
            <Press label="加入" onPress={() => add(cut(text))} style={{ minHeight: sz(40), justifyContent: "center", paddingHorizontal: sp(12), marginRight: -6, borderRadius: 12, backgroundColor: c.accent }}>
              <Text variant="callout" bold tone="onAccent">
                加入
              </Text>
            </Press>
          ) : null
        }
      />
      {value.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          {value.map((t) => (
            <Press key={t} label={`拿掉${t}`} onPress={() => onChange(value.filter((x) => x !== t))} style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: sz(42), paddingHorizontal: sp(14), borderRadius: 14, backgroundColor: c.accent }}>
              <Text variant="callout" bold tone="onAccent" style={{ flexShrink: 1 }}>
                {t}
              </Text>
              <Icon name="close" size={18} color={c.textOnAccent} />
            </Press>
          ))}
        </View>
      ) : null}
      <Words list={more} say="加入" onPick={pick} />
    </View>
  );
}

/** 一排建議，左右滑，點一下就用。 */
function Words({ list, say, icon = true, onPick }: { list: string[]; say: string; icon?: boolean; onPick: (t: string) => void }) {
  const { c, sz, sp } = useTheme();
  if (!list.length) return null;
  return (
    <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: sp(8), paddingRight: sp(12) }}>
      {list.map((t) => (
        <Press key={t} label={`${say}${t}`} onPress={() => onPick(t)} style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: sz(42), paddingHorizontal: sp(12), borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
          {icon ? <Icon name="add" size={18} color={c.accentText} /> : null}
          <Text variant="callout">{t}</Text>
        </Press>
      ))}
    </ScrollView>
  );
}

/** 只填一個、但有別人用過的寫法可以點的欄位（學校、科系、是誰介紹、哪一個群組）：寫法一致，才找得到同一所學校的人。 */
export type WordInputProps = { label: string; value: string; onChange: (v: string) => void; pool: string; max: number | null; hint?: string; error?: string | null };
export function WordInput({ label, value, onChange, pool, max, hint, error }: WordInputProps) {
  const { sp } = useTheme();
  const word = useLater(value.trim());
  const { data } = useApi<{ list: string[] }>(idGet("terms/suggest", { pool, text: word }), { fresh: 300, keep: true });
  const list = (data?.list ?? []).filter((t) => t !== value.trim()).slice(0, 12);
  return (
    <View style={{ gap: sp(8) }}>
      <Field label={label} value={value} onChange={onChange} hint={hint} error={error} max={max ?? undefined} clearable placeholder={list.length ? "打字，或點下面的" : undefined} />
      <Words list={list} say="用" icon={false} onPick={onChange} />
    </View>
  );
}
