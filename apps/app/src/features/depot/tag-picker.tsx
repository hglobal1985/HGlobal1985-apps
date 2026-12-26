/** 挑標籤：已經選的一顆一顆列出來（點一下拿掉），打字找，找不到的可以新增或申請。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useViewer } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Button, Field, flashText, Icon, LoadingRow, Press, Text } from "@kit/ui";
import type { DepotTag } from "@shared/depot.ts";
import { isSuper } from "@shared/member.ts";
import { KIND_WORD } from "../admin/files/part.ts";
import { findTags, sameTag } from "./core.ts";

const FEW = 12;
export const useTags = () => useApi<{ items: DepotTag[] }>("/depot/tags", { fresh: 60 });
type Props = {
  value: readonly number[];
  onChange: (tags: number[]) => void;
  /** 課程自己帶來的，這裡拿不掉。 */
  fixed?: readonly number[];
  /** 先推薦的（檔名裡寫到的品牌）。 */
  hints?: readonly number[];
  /** 申請新標籤時，一起記下是為了哪個檔案。 */
  file?: string;
};
export function TagPicker({ value, onChange, fixed = [], hints, file }: Props) {
  const { c, sp } = useTheme();
  const boss = isSuper(useViewer());
  const { data } = useTags();
  const [text, setText] = useState("");
  const [all, setAll] = useState(false);
  if (!data) return <LoadingRow />;
  const tags = data.items;
  const at = new Map(tags.map((t) => [t.no, t]));
  const found = findTags(tags, text, hints).filter((t) => !value.includes(t.no) && !fixed.includes(t.no));
  const list = all ? found : found.slice(0, FEW);
  const name = text.replace(/\s+/g, " ").trim();
  const add = (no: number) => (onChange([...value, no]), setText(""));
  const make = async (kind: DepotTag["kind"]) => {
    try {
      if (boss) {
        const { tag } = await api<{ tag: DepotTag }>("POST", "/depot/tags/new", { kind, name });
        void refresh("/depot/tags", "/admin/depot");
        return add(tag.no);
      }
      const r = await api<{ state: "have" | "sent" | "waiting"; tag?: DepotTag }>("POST", "/depot/tags/ask", { kind, name, ...(file ? { file } : {}) });
      if (r.tag) return add(r.tag.no);
      setText("");
      flashText(r.state === "waiting" ? `「${name}」已經有人申請了，等管理員通過` : `已送出申請，通過以後${file ? "會自動貼上" : "會通知你"}`);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  const pill = (t: DepotTag, on: boolean, stuck = false) => (
    <Press
      key={t.no}
      label={stuck ? `${t.name}（課程帶來的，要到課程裡改）` : on ? `拿掉「${t.name}」` : `加上「${t.name}」`}
      onPress={() => (stuck ? flashText("這是課程帶來的標籤，要到課程裡改") : on ? onChange(value.filter((n) => n !== t.no)) : add(t.no))}
      style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: 40, maxWidth: "100%", paddingHorizontal: sp(13), borderRadius: 999, borderWidth: on ? 0 : 1, borderColor: c.border, backgroundColor: on ? c.accentSoft : c.surface }}
    >
      <Text lines={1} variant="callout" bold={on} tone={on ? "accent" : "default"} style={{ flexShrink: 1 }}>
        {t.emoji ? `${t.emoji} ` : ""}
        {t.name}
      </Text>
      {on ? <Icon name={stuck ? "lock-closed" : "close"} size={15} color={c.accentText} /> : null}
    </Press>
  );
  const row = { flexDirection: "row", flexWrap: "wrap", gap: sp(8) } as const;
  const lack = name ? (["brand", "cat"] as const).filter((k) => !sameTag(tags, k, name)) : [];
  return (
    <View style={{ gap: sp(12) }}>
      {value.length + fixed.length ? (
        <View style={row}>
          {fixed.flatMap((n) => at.get(n) ?? []).map((t) => pill(t, true, true))}
          {value.flatMap((n) => at.get(n) ?? []).map((t) => pill(t, true))}
        </View>
      ) : (
        <Text tone="muted">還沒有標籤</Text>
      )}
      <Field kind="search" icon="search" value={text} onChange={setText} placeholder="找品牌或分類" clearable max={40} />
      <View style={row}>
        {list.map((t) => pill(t, false))}
        {found.length > list.length ? <Button size="small" variant="ghost" label={`展開全部 ${found.length} 個`} onPress={() => setAll(true)} /> : null}
      </View>
      {lack.length ? (
        <View style={row}>
          {lack.map((k) => (
            <Button key={k} size="small" variant="secondary" icon="add" label={`${boss ? "新增" : "申請"}${KIND_WORD[k]}「${name}」`} onPress={() => void make(k)} />
          ))}
        </View>
      ) : null}
    </View>
  );
}
