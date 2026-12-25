/** 新增、修改一種內容：名字、顏色、哪些標籤算這一種、排在第幾個。先改在草稿上，按發布才生效。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, Field, Icon, IconButton, Press, Text, useSheetDismiss } from "@kit/ui";
import { norm } from "@shared/text.ts";
import { newColor, newTopicId } from "@shared/topic-say.ts";
import { TOPIC_COLORS, TOPIC_TAG_KINDS, tagKind, tagName, type Topic, type TopicDoc } from "@shared/topics.ts";
import type { Part } from "./part.ts";

const KIND_WORD = Object.fromEntries(TOPIC_TAG_KINDS.map((k) => [k.key, k.label]));

export default function TopicSheet({ book, doc, edit, topic, onClose }: Part & { topic: Topic | null; onClose: () => void }) {
  const { sp } = useTheme();
  const list = doc.topics.groups;
  const first = useMemo<Topic>(() => topic ?? { id: newTopicId(doc.topics), name: "", color: newColor(doc.topics), tags: [] }, [topic, doc.topics]);
  const [t, setT] = useState(first);
  const [at, setAt] = useState(topic ? list.indexOf(topic) : 0);
  const dirty = JSON.stringify(t) !== JSON.stringify(first) || (!!topic && at !== list.indexOf(topic));
  const put = (f: (g: Topic[]) => Topic[]) => edit((d) => ({ ...d, topics: { ...d.topics, groups: f(d.topics.groups) } }));
  const save = () =>
    put((g) => {
      const rest = g.filter((x) => x.id !== t.id);
      return [...rest.slice(0, at), { ...t, name: t.name.trim() }, ...rest.slice(at)];
    });
  const size = topic ? list.length : list.length + 1;
  return (
    <EditSheet title={topic ? `修改「${topic.name}」` : "新增一種內容"} tall dirty={dirty} saveLabel="好" why={!t.name.trim() ? "先寫名字" : !t.tags.length ? "至少選一個標籤" : undefined} onSave={save} onClose={onClose}>
      <Field label="名字" value={t.name} max={20} onChange={(name) => setT({ ...t, name })} placeholder="例如：公益" />
      <Colors value={t.color} onChange={(color) => setT({ ...t, color })} />
      <Tags book={book} value={t.tags} onChange={(tags) => setT({ ...t, tags })} />
      <View style={{ gap: sp(6) }}>
        <Text bold>排在第幾個</Text>
        <Text variant="caption" tone="muted">
          一支影片同時符合好幾種時，短影音的比例算在排前面的那一種。
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
          <Button size="small" variant="secondary" label="往前" disabled={at <= 0} onPress={() => setAt(at - 1)} />
          <Text bold>
            第 {at + 1} 個，共 {size} 個
          </Text>
          <Button size="small" variant="secondary" label="往後" disabled={at >= size - 1} onPress={() => setAt(at + 1)} />
        </View>
      </View>
      {topic ? <Remove onRemove={() => edit((d) => ({ ...d, topics: without(d.topics, topic.id) }))} name={topic.name} /> : null}
    </EditSheet>
  );
}
/** 刪掉一種：每一種身分對它的比例也一起拿掉。 */
const without = (d: TopicDoc, id: string): TopicDoc => ({
  groups: d.groups.filter((g) => g.id !== id),
  set: Object.fromEntries(Object.entries(d.set).map(([k, s]) => [k, Object.fromEntries(Object.entries(s).filter(([x]) => x !== id))])) as TopicDoc["set"],
});
function Remove({ onRemove, name }: { onRemove: () => void; name: string }) {
  const close = useSheetDismiss();
  return <Button variant="danger" icon="trash-outline" label={`刪掉「${name}」這一種`} onPress={() => close(onRemove)} />;
}
function Colors({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  const { c, sp, sz } = useTheme();
  const list = TOPIC_COLORS.includes(value) ? TOPIC_COLORS : [value, ...TOPIC_COLORS];
  return (
    <View style={{ gap: sp(6) }}>
      <Text bold>顏色</Text>
      <View role="radiogroup" aria-label="顏色" style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {list.map((x, i) => (
          <Press key={x} role="radio" aria-checked={x === value} label={`第 ${i + 1} 種顏色`} onPress={() => onChange(x)} style={{ width: sz(44), height: sz(44), borderRadius: 14, backgroundColor: x, alignItems: "center", justifyContent: "center", borderWidth: x === value ? 3 : 0, borderColor: c.text }}>
            {x === value ? <Icon name="checkmark" size={22} color={c.textOnAccent} /> : null}
          </Press>
        ))}
      </View>
    </View>
  );
}
/** 選好的排在上面；下面打字找品牌、分類、系列、關鍵字。 */
function Tags({ book, value, onChange }: { book: Part["book"]; value: string[]; onChange: (tags: string[]) => void }) {
  const { c, sp, sz } = useTheme();
  const [q, setQ] = useState("");
  const all = [{ key: "brand:*", label: "任何一個品牌", n: 0 }, ...book.tags];
  const label = (k: string) => all.find((t) => t.key === k)?.label ?? tagName(k);
  const words = norm(q);
  const hit = all.filter((t) => !value.includes(t.key) && norm(t.label).includes(words)).slice(0, 40);
  return (
    <View style={{ gap: sp(8) }}>
      <Text bold>哪些標籤算這一種</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
        {value.map((k) => (
          <View key={k} style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.accentSoft, borderRadius: 12, paddingLeft: sp(12), minHeight: sz(42) }}>
            <Text bold tone="accent">
              {label(k)}
            </Text>
            <IconButton icon="close" label={`拿掉 ${label(k)}`} color={c.accentText} onPress={() => onChange(value.filter((x) => x !== k))} />
          </View>
        ))}
      </View>
      <Field kind="search" value={q} onChange={setQ} placeholder="找品牌、分類、系列、關鍵字" />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
        {hit.map((t) => (
          <Press key={t.key} onPress={() => onChange([...value, t.key])} style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: sz(42), borderRadius: 12, borderWidth: 1, borderColor: c.border, paddingHorizontal: sp(12) }}>
            <Icon name="add" size={16} color={c.textMuted} />
            <Text>{t.label}</Text>
            <Text variant="caption" tone="muted">
              {t.key === "brand:*" ? "" : `${KIND_WORD[tagKind(t.key)] ?? ""}${t.n ? ` ${t.n}` : ""}`}
            </Text>
          </Press>
        ))}
      </View>
    </View>
  );
}
