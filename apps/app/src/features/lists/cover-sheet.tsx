/** 換清單的封面：① 文字 ② 圖庫底圖 ③ 漸層色（杜杜龍 2026-11-22 定的順序；會員不能上傳自己的圖）。 */
import { useState } from "react";
import { View } from "react-native";
import { api, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { EditSheet, Field, fromPic, Icon, Img, Press, Text, TextCover } from "@kit/ui";
import { LIST_COLORS, LIST_TITLE_MAX, type ListBackdrop, type ListColor, type ListCover, type ListCoverSet } from "@shared/walk/list.ts";
import { freshLists } from "./add.tsx";
import { fill, ListCoverView } from "./cover.tsx";

const NAME: Record<ListColor, string> = { forest: "佈景的風景", ocean: "深海藍", wine: "酒紅", amber: "琥珀金", lavender: "薰衣草紫", coffee: "咖啡棕", coral: "珊瑚橘", ink: "墨黑", rose: "玫瑰粉", teal: "湖水青" };
export function CoverSheet({ id, title, set, now, onClose }: { id: string; title: string; set: ListCoverSet; now: ListCover; onClose: () => void }) {
  const { sp } = useTheme();
  const { data: bgs } = useApi<{ items: ListBackdrop[] }>("/list-backdrops", { fresh: 600 });
  const [v, setV] = useState(set);
  // 動了任何一樣，就從「用內容的圖」換回文字封面。
  const put = (part: Partial<ListCoverSet>) => setV({ ...v, ...part, mode: "text" });
  const dirty = JSON.stringify(v) !== JSON.stringify(set);
  const bg = bgs?.items.find((b) => b.id === v.bg)?.pic ?? null;
  const shown: ListCover = v.mode === "item" ? now : { text: v.text.trim() || title, color: v.color, pic: bg };
  return (
    <EditSheet title="更換封面" tall dirty={dirty} onClose={onClose} onSave={async () => { await api("PUT", `/lists/${id}`, { cover: v }); await freshLists(); }}>
      <ListCoverView cover={shown} w={680} ratio={1.9} radius={16} />
      {v.mode === "item" ? <Text variant="caption" tone="muted">現在用的是內容的圖。改下面任何一樣，就會換成文字封面。</Text> : null}
      <Field label="封面上的文字" value={v.text} onChange={(text) => put({ text })} max={LIST_TITLE_MAX} placeholder={title} hint="不填就用清單名稱" clearable />
      {bgs?.items.length ? (
        <Group title="圖庫底圖">
          {bgs.items.map((b) => (
            <Pick key={b.id} label={b.name} on={v.mode === "text" && v.bg === b.id} onPress={() => put({ bg: v.bg === b.id ? null : b.id })} wide>
              <Img {...fromPic(b.pic)} w={110} fill />
            </Pick>
          ))}
        </Group>
      ) : null}
      <Group title="佈景的風景、漸層色">
        {LIST_COLORS.map((k) => (
          <Pick key={k} label={NAME[k]} on={v.mode === "text" && !v.bg && v.color === k} onPress={() => put({ color: k, bg: null })}>
            {k === LIST_COLORS[0] ? <TextCover title="" w={56} h={56} /> : <View style={[{ flex: 1 }, fill(k) as object]} />}
          </Pick>
        ))}
      </Group>
      <View style={{ height: sp(4) }} />
    </EditSheet>
  );
}
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const { sp } = useTheme();
  return (
    <View style={{ gap: sp(8) }}>
      <Text bold>{title}</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(10) }}>{children}</View>
    </View>
  );
}
/** 一格可以選的：選中的有金框和打勾。 */
function Pick({ label, on, onPress, wide, children }: { label: string; on: boolean; onPress: () => void; wide?: boolean; children: React.ReactNode }) {
  const { c, sz } = useTheme();
  return (
    <Press label={label} aria-pressed={on} onPress={onPress} style={{ width: sz(wide ? 104 : 56), height: sz(56), borderRadius: 12, overflow: "hidden", borderWidth: on ? 3 : 1, borderColor: on ? c.gold : c.border }}>
      {children}
      {on ? (
        <View style={{ position: "absolute", right: 3, bottom: 3, borderRadius: 99, backgroundColor: c.surface }}>
          <Icon name="checkmark-circle" size={20} color={c.accentText} />
        </View>
      ) : null}
    </Press>
  );
}
