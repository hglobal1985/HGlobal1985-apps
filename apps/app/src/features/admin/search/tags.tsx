/** 一鍵標籤：找課頁搜尋框下面那一排，按了直接找。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Field, FormBlock, IconButton, SortList, Text } from "@kit/ui";

const [MOST, LONG] = [20, 12];
export function Tags({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const { sp } = useTheme();
  const [text, setText] = useState("");
  const word = text.trim();
  const why = tags.includes(word) ? "已經有了" : tags.length >= MOST ? `最多 ${MOST} 個` : "";
  const add = () => {
    if (!word || why) return;
    onChange([...tags, word]);
    setText("");
  };
  return (
    <FormBlock title="一鍵標籤" hint="找課頁搜尋框下面那一排，按了就直接找。按住左邊的點可以拖。">
      <SortList
        items={tags}
        keyOf={(t) => t}
        label={(t) => t}
        onChange={onChange}
        render={(t) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
            <Text style={{ flex: 1 }}>{t}</Text>
            <IconButton icon="close" label={`拿掉「${t}」`} onPress={() => onChange(tags.filter((x) => x !== t))} />
          </View>
        )}
      />
      <Field value={text} onChange={setText} max={LONG} placeholder="加一個詞" onEnter={add} />
      <Button fullWidth variant="secondary" icon="add" label={why || "加上去"} disabled={!word || !!why} onPress={add} />
    </FormBlock>
  );
}
