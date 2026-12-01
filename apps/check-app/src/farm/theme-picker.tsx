import { Pressable, Text, View } from "react-native";
import { PixelBox } from "./pixel-box";
import { Sprite } from "./sprite";
import { THEMES, type ThemeId } from "./themes";
import { GameText } from "./ui";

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

/**
 * 畫面風格選擇（只有作業管理員會看到，放在作業設定頁；學員不能切換）。
 * 之後新增風格只要在 themes.ts 的 THEMES 加一筆，這裡會自動多一張卡片。
 */
export function ThemePicker({ value, onPick }: { value: ThemeId; onPick: (id: ThemeId) => void }) {
  return (
    <View style={{ gap: 10 }}>
      {THEMES.map((t) => {
        const on = t.id === value;
        return (
          <Pressable key={t.id} accessibilityRole="radio" accessibilityState={{ selected: on }} accessibilityLabel={`${t.name}${on ? "，使用中" : ""}`} onPress={() => (on ? undefined : onPick(t.id))}>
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
      <Text style={{ fontSize: 12, color: "#8a6a44" }}>這份作業的所有學員都會看到這個風格，學員自己不能換。</Text>
    </View>
  );
}
