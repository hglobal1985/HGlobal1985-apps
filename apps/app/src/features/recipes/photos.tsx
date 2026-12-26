/** 編輯食譜的照片：第一張就是封面。加了、刪了、換順序都馬上生效。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, mutate, peek, put, upload, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { CardGrid, flashText, fromPic, Icon, Img, LoadingRow, Menu, pickImages, Pill, Press, Text, undoBar, type UndoInfo } from "@kit/ui";
import { RECIPE_PHOTOS_MAX, type RecipePage, type RecipePhoto } from "@shared/walk/recipe.ts";
import { shotInfo } from "../albums/shot.ts";
import { freshRecipes } from "./say.ts";

export default function Photos({ url, pics }: { url: string; pics: readonly RecipePhoto[] }) {
  const { c, sp } = useTheme();
  const [busy, setBusy] = useState("");
  const say = (e: unknown) => flashText(errorText(e), "bad");
  const add = async () => {
    const list = await pickImages({ many: true, max: 2000 });
    for (const [i, p] of list.entries()) {
      setBusy(list.length > 1 ? `上傳中 ${i + 1}/${list.length}` : "上傳中");
      try {
        const { photo } = await upload<{ photo: RecipePhoto }>(withQuery(`${url}/photos`, { info: await shotInfo(p) }), p.file);
        const now = peek<RecipePage>(url);
        if (now) put(url, { ...now, pics: [...now.pics, photo] });
      } catch (e) {
        say(e);
        break;
      } finally {
        p.forget();
      }
    }
    setBusy("");
    if (list.length) void freshRecipes();
  };
  const order = (next: RecipePhoto[]) => void mutate<RecipePage>(url, (d) => ({ ...d, pics: next }), () => api("PUT", `${url}/photos/order`, { ids: next.map((p) => p.id) })).catch(say);
  const move = (i: number, to: number) => {
    const next = [...pics];
    next.splice(to, 0, ...next.splice(i, 1));
    order(next);
  };
  const drop = (id: string) =>
    void mutate<RecipePage, { undo: UndoInfo }>(url, (d) => ({ ...d, pics: d.pics.filter((p) => p.id !== id) }), () => api("DELETE", `${url}/photos/${id}`))
      .then((r) => undoBar(r.undo, freshRecipes))
      .catch(say);
  return (
    <View style={{ gap: sp(8) }}>
      <Text bold>照片</Text>
      <CardGrid min={104} gap={10}>
        {pics.map((p, i) => (
          <View key={p.id} style={{ borderRadius: 12, overflow: "hidden" }}>
            <Img {...fromPic(p.pic)} w={140} ratio={1} />
            {i === 0 ? (
              <View style={{ position: "absolute", left: 6, bottom: 6 }}>
                <Pill label="封面" tone="solid" />
              </View>
            ) : null}
            <View style={{ position: "absolute", right: 2, top: 2, borderRadius: 99, backgroundColor: "rgba(0,0,0,0.5)" }}>
              <Menu
                color={c.textOnAccent}
                label={`第 ${i + 1} 張照片的更多動作`}
                items={[
                  i ? { label: "設為封面", icon: "image-outline", onPress: () => move(i, 0) } : null,
                  i ? { label: "往前一格", icon: "arrow-back", onPress: () => move(i, i - 1) } : null,
                  i < pics.length - 1 ? { label: "往後一格", icon: "arrow-forward", onPress: () => move(i, i + 1) } : null,
                  { label: "刪除這張", icon: "trash-outline", danger: true, onPress: () => drop(p.id) },
                ]}
              />
            </View>
          </View>
        ))}
        {pics.length < RECIPE_PHOTOS_MAX ? (
          <Press label="加照片" disabled={!!busy} onPress={() => void add()} style={{ aspectRatio: 1, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: c.accent, alignItems: "center", justifyContent: "center", gap: 4 }}>
            {busy ? <LoadingRow size={28} /> : <Icon name="add" size={30} color={c.accentText} />}
            <Text variant="caption" tone="accent" bold center>
              {busy || "加照片"}
            </Text>
          </Press>
        ) : null}
      </CardGrid>
    </View>
  );
}
