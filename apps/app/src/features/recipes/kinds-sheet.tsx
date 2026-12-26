/** 整理食譜分類（總部）：拖順序、改名字、新增、刪除。按了就生效。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EditSheet, Field, flashText, Menu, SortList, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { RecipeKind } from "@shared/walk/recipe.ts";
import { freshRecipes } from "./say.ts";

export default function KindsSheet({ kinds, onClose }: { kinds: RecipeKind[]; onClose: () => void }) {
  const { sp, sz } = useTheme();
  const [list, setList] = useState(kinds);
  const [from, setFrom] = useState(kinds);
  const [edit, setEdit] = useState<RecipeKind | "new" | null>(null);
  if (kinds !== from) {
    setFrom(kinds);
    setList(kinds);
  }
  const act = (p: Promise<{ undo?: UndoInfo }>) =>
    void p
      .then((r) => {
        void freshRecipes();
        if (r.undo) undoBar(r.undo, freshRecipes);
      })
      .catch((e) => {
        setList(kinds);
        flashText(errorText(e), "bad");
      });
  const sort = (next: RecipeKind[]) => {
    setList(next);
    act(api("PUT", "/recipe-kinds", { ids: next.map((k) => k.id) }));
  };
  return (
    <BottomSheet title="整理食譜分類" subtitle="拖左邊的把手換順序，按了就生效" onClose={onClose}>
      <SortList
        items={list}
        keyOf={(k) => k.id}
        label={(k) => k.name}
        onChange={sort}
        render={(k) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sz(56) }}>
            <Text bold style={{ flex: 1 }}>
              {k.name}
            </Text>
            <Text tone="muted">{k.count} 道</Text>
            <Menu
              label={`${k.name}的更多動作`}
              items={[
                { label: "改名字", icon: "create-outline", onPress: () => setEdit(k) },
                { label: "刪除分類", sub: k.count ? "裡面的食譜會變成沒有分類" : undefined, icon: "trash-outline", danger: true, onPress: () => act(api("DELETE", `/recipe-kinds/${k.id}`)) },
              ]}
            />
          </View>
        )}
      />
      <Button variant="secondary" icon="add" label="新增分類" onPress={() => setEdit("new")} />
      {edit ? <NameSheet kind={edit === "new" ? null : edit} onClose={() => setEdit(null)} /> : null}
    </BottomSheet>
  );
}
function NameSheet({ kind, onClose }: { kind: RecipeKind | null; onClose: () => void }) {
  const [name, setName] = useState(kind?.name ?? "");
  const save = async () => {
    await (kind ? api("PUT", "/recipe-kinds", { id: kind.id, name: name.trim() }) : api("POST", "/recipe-kinds", { name: name.trim() }));
    await freshRecipes();
  };
  return (
    <EditSheet title={kind ? "改分類的名字" : "新增分類"} dirty={!!name.trim() && name.trim() !== kind?.name} onClose={onClose} onSave={save}>
      <Field label="分類名稱" value={name} onChange={setName} max={12} autoFocus placeholder="例：湯品" />
    </EditSheet>
  );
}
