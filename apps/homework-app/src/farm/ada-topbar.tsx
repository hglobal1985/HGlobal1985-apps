/**
 * 亞達城的「頂端工具列」元件（杜杜龍 2026-12-02）：花園首頁與交誼廳共用，永遠在最上面、位置與長相完全相同。
 * - 左邊：頭像＋獎銜（橘色小標）＋暱稱＋等級條（按了去「我的」）；沒有金幣、沒有星星數。
 * - 中間置中：作業大標題＋「花園 Lv・稱號」這一組只在中央大花園（首頁）顯示，交誼廳等其他頁面不顯示（showTitle＝false）。
 * - 右邊的按鈕由 AdaDock 負責（花園首頁＝老師回覆，其他頁＝關閉 ✕），這裡只為它留位置。
 */
import { router } from "expo-router";
import { Text, View, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Avatar } from "@/kit";
import { useSession } from "@/state/session";
import { Squish } from "./fx";
import { levelOf, titleOf } from "./fx-game";

export const INK = "#4a3a5a";

/** 外圈深色描邊的字（遊戲標題字）。 */
export function OutlinedText({ children, size, color = "#fff", style }: { children: string; size: number; color?: string; style?: TextStyle }) {
  const base: TextStyle = { fontSize: size, fontWeight: "900", textAlign: "center", ...style };
  const offs: [number, number][] = [[-2, 0], [2, 0], [0, -2], [0, 2], [-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]];
  return (
    <View>
      {offs.map(([x, y], i) => (
        <Text key={i} style={[base, { position: "absolute", left: x, top: y, right: -x, color: INK }]}>{children}</Text>
      ))}
      <Text style={[base, { color }]}>{children}</Text>
    </View>
  );
}

export const chip = { backgroundColor: "#fffdf0", borderWidth: 3, borderColor: INK, borderTopLeftRadius: 20, borderTopRightRadius: 10, borderBottomRightRadius: 18, borderBottomLeftRadius: 10 } as const;

let lastTotal = 0; // 上一次知道的總分：交誼廳的作業資料還在載入時先用它，個人資訊不用等
export function AdaTopBar({ title, total, showTitle = true }: { title: string; total?: number; showTitle?: boolean }) {
  const insets = useSafeAreaInsets();
  const { me } = useSession();
  if (total !== undefined) lastTotal = total;
  const t = total ?? lastTotal;
  const lv = levelOf(t);
  const into = (Math.max(0, t) % 10) / 10;
  const rank = me?.rank ?? null;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 8, right: 8, top: insets.top + 6 }}>
      <View style={{ flexDirection: "row", marginRight: 64 }}>
        <Squish onPress={() => router.push("/me")} accessibilityRole="button" accessibilityLabel="頭像（我的）" style={{ flexShrink: 1 }}>
          <View style={[chip, { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2, paddingLeft: 3, paddingRight: 10 }]}>
            <View style={{ borderWidth: 2.5, borderColor: INK, borderRadius: 22, overflow: "hidden" }}>
              <Avatar name={me?.name ?? "我"} url={me?.avatarUrl} sizePx={36} />
            </View>
            <View style={{ flexShrink: 1, minWidth: 0 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                {rank ? (
                  <View style={{ backgroundColor: "#ffb347", borderWidth: 1.5, borderColor: INK, borderRadius: 8, paddingHorizontal: 5 }}>
                    <Text style={{ fontSize: 10, fontWeight: "900", color: INK }} numberOfLines={1}>{rank}</Text>
                  </View>
                ) : null}
                <Text style={{ fontSize: 13, fontWeight: "900", color: INK, flexShrink: 1 }} numberOfLines={1}>{me?.name || "我"}</Text>
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 1 }}>
                <Text style={{ fontSize: 12, fontWeight: "900", color: INK }}>{`Lv${lv}`}</Text>
                <View style={{ width: 44, height: 8, borderRadius: 4, borderWidth: 2, borderColor: INK, backgroundColor: "#fff", overflow: "hidden" }}>
                  <View style={{ width: `${Math.round(into * 100)}%`, height: "100%", backgroundColor: "#ffb347" }} />
                </View>
              </View>
            </View>
          </View>
        </Squish>
      </View>
      {showTitle ? (
        <View style={{ alignItems: "center", marginTop: 4 }} pointerEvents="none">
          <OutlinedText size={22}>{title}</OutlinedText>
          <OutlinedText size={11} color="#fff7c2">{`花園 Lv${lv}・${titleOf(lv)}`}</OutlinedText>
        </View>
      ) : null}
    </View>
  );
}
