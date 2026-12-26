/** 食譜的文字：「材料：」「做法：」這種短標題自動標出來，獨立一行的影片網址變成影片，其他照原文（可以長按複製）。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Text } from "@kit/ui";
import { type RecipePart, recipeLines } from "@shared/walk/recipe.ts";
import { RecipeVideo } from "./video";

export function RecipeBody({ parts, title }: { parts: readonly RecipePart[]; title: string }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ gap: sp(14) }}>
      {parts.map((p, i) =>
        "video" in p ? (
          <RecipeVideo key={i} type={p.video} id={p.ref} title={title} />
        ) : (
          <View key={i} style={{ gap: sp(4) }}>
            {recipeLines(p.text).map((x, n) =>
              x.head ? (
                <View key={n} style={{ flexDirection: "row", alignItems: "center", gap: sp(8), marginTop: n ? sp(10) : 0 }}>
                  <View style={{ width: 4, height: sp(20), borderRadius: 2, backgroundColor: c.gold }} />
                  <Text variant="headline" role="heading" aria-level={2}>
                    {x.text}
                  </Text>
                </View>
              ) : x.text ? (
                <Text key={n} selectable style={{ fontSize: 17, lineHeight: 28 }}>
                  {x.text}
                </Text>
              ) : (
                <View key={n} style={{ height: sp(6) }} />
              ),
            )}
          </View>
        ),
      )}
    </View>
  );
}
