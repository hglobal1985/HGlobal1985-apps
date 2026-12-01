import { Pressable, Text, View } from "react-native";
import { PixelBox } from "./pixel-box";
import { Sprite } from "./sprite";
import { setFarmTheme, THEMES, type ThemeId, useFarmTheme } from "./themes";
import { GameText } from "./ui";
import { flash } from "@/kit";

/** 預覽小圖：用各風格自己的素材（theme 強制指定），所以沒選用的風格也看得到長相。 */
function Preview({ id }: { id: ThemeId }) {
  const bg = id === "garden" ? "#c9a574" : "#9ed67e";
  return (
    <View style={{ backgroundColor: bg, borderRadius: id === "garden" ? 8 : 0, borderWidth: 2, borderColor: id === "garden" ? "#a9854f" : "#6e4322", padding: 6, flexDirection: "row", alignItems: "flex-end", gap: 4 }}>
      {(["seed", "sprout", "flower", "tomato"] as const).map((n) => <Sprite key={n} name={n} px={1.5} theme={id} />)}
      <Sprite name="coin" px={2} theme={id} />
    </View>
  );
}

/** 畫面風格選擇（「我的」頁）。之後新增風格只要在 themes.ts 的 THEMES 加一筆，這裡會自動多一張卡片。 */
export function ThemePicker() {
  const cur = useFarmTheme();
  return (
    <View style={{ gap: 10 }}>
      {THEMES.map((t) => {
        const on = t.id === cur;
        return (
          <Pressable
            key={t.id}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${t.name}${on ? "，使用中" : ""}`}
            onPress={() => {
              if (on) return;
              setFarmTheme(t.id);
              flash("已換成「" + t.name + "」");
            }}
          >
            <PixelBox tone={on ? "gold" : "cream"} gap={6}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <Preview id={t.id} />
                <View style={{ flex: 1, gap: 2 }}>
                  <GameText size={17}>{t.name}</GameText>
                  <Text style={{ fontSize: 12, color: "#8a6a44", fontWeight: "600" }}>{t.note}</Text>
                </View>
                <GameText size={13}>{on ? "✓ 使用中" : "選用"}</GameText>
              </View>
            </PixelBox>
          </Pressable>
        );
      })}
      <Text style={{ fontSize: 12, color: "#8a6a44" }}>風格只記在這支裝置上。之後會陸續增加新風格。</Text>
    </View>
  );
}
