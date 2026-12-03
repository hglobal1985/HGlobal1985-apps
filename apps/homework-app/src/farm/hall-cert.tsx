/** 交誼廳「證書」（從 ada-hall.tsx 拆出，杜杜龍 2026-12-03，內容不變）。 */
import { Pressable, Text, View } from "react-native";
import { type Certificate } from "@homework/contract";
import { PixelBox } from "@/farm/pixel-box";
import { Sprite } from "@/farm/sprite";
import { Bob } from "@/farm/anim";
import { FarmPanel, GameText } from "@/farm/ui";
import { useData } from "@/state/session";
import { flash, Loading, Note, T } from "@/kit";


export function Cert({ id }: { id: string }) {
  const c = useData<Certificate>(`/activities/${id}/certificate`);
  if (!c.data) return c.error ? <Note tone="bad">{c.error}</Note> : <Loading />;
  const v = c.data;
  if (!v.eligible) return <FarmPanel><View style={{ alignItems: "center", gap: 8 }}><Sprite name="seed" px={4} /><T style={{ textAlign: "center" }}>{v.reason}</T></View></FarmPanel>;
  return (
    <PixelBox tone="gold" bw={4} pad={18} gap={8} innerStyle={{ alignItems: "center", gap: 8 }}>
      <Bob px={4}><Sprite name="trophy" px={6} /></Bob>
      <GameText size={26}>豐收證書</GameText>
      <Text style={{ color: "#6e4f30", fontWeight: "700" }}>茲證明</Text>
      <GameText size={28}>{v.name}</GameText>
      <Text style={{ color: "#4a2c14", textAlign: "center", lineHeight: 22, fontWeight: "700" }}>在「{v.title}」{v.houseName ? `（${v.houseName}小屋）` : ""}認真耕耘花園，{"\n"}一共收成 {v.total} 枚金幣。</Text>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Sprite name="star" px={3} /><Sprite name="tomato" px={3} /><Sprite name="star" px={3} />
      </View>
      <Pressable accessibilityRole="button" onPress={() => flash("可以截圖保存", "長按畫面或用手機截圖")}>
        <Text style={{ color: "#6e4f30", fontSize: 13, fontWeight: "700" }}>頒發日期 {v.issuedOn}</Text>
      </Pressable>
    </PixelBox>
  );
}
