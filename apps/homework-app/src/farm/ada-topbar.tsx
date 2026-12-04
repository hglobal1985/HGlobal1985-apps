/**
 * 亞達城的「頂端工具列」元件（杜杜龍 2026-12-02）：花園首頁與交誼廳共用，永遠在最上面、位置與長相完全相同。
 * - 左邊：頭像＋獎銜（橘色小標）＋暱稱＋等級條（按了直接進「我的」）；沒有金幣、沒有星星數。
 * - 中間置中：作業大標題＋「Lv・稱號」這一組只在中央大花園（首頁）顯示，交誼廳等其他頁面不顯示（showTitle＝false）。
 * - 右邊的按鈕由 AdaDock 負責（花園首頁＝班主任回覆，其他頁＝關閉 ✕），這裡只為它留位置。
 */
import { router } from "expo-router";
import type { ReactNode } from "react";
import { Platform, Text, View, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { levelIcon, levelTitle, type LevelView } from "@homework/contract";
import { Avatar } from "@/kit";
import { useData, useSession } from "@/state/session";
import { MailButton, ringShadow, useRegisterTopBar } from "./ada-dock";
import { Squish } from "./fx";
import { INK } from "./util";

export { INK };

/** 外圈深色描邊的字（遊戲標題字）。 */
export function OutlinedText({ children, size, color = "#fff", style }: { children: string; size: number; color?: string; style?: TextStyle }) {
  const base: TextStyle = { fontSize: size, fontWeight: "900", textAlign: "center", ...style };
  // 網頁：圓形外圈描邊（邊緣平滑，不會刺刺的；杜杜龍 2026-12-04）
  if (Platform.OS === "web") return <Text style={[base, { color, textShadow: ringShadow(Math.max(1.8, size * 0.09)) } as object]}>{children}</Text>;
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

/**
 * 個人資訊卡元件（杜杜龍 2026-12-02）：不論是自己、參觀別人的花園、任何頁面，顯示都一樣——
 * 頭像＋獎銜（橘色小標）＋暱稱＋「花園等級＋稱號」＋經驗值進度條；高度固定 48（與「班主任回覆」鈕同高）。
 */
export function ProfileCard({ name, avatarUrl, level, progress, rank, onPress, label }: { name: string; avatarUrl?: string | null; level: number; /** 這一級的經驗值進度 0～1。 */ progress: number; rank?: string | null; onPress?: () => void; label?: string }) {
  return (
    <Squish onPress={() => onPress?.()} accessibilityRole={onPress ? "button" : undefined} accessibilityLabel={label ?? name} style={{ flexShrink: 1 }}>
      <View style={[chip, { flexDirection: "row", alignItems: "center", gap: 6, height: 52, paddingLeft: 3, paddingRight: 10, paddingBottom: 3 }]}>
        <View style={{ borderWidth: 2.5, borderColor: INK, borderRadius: 22, overflow: "hidden" }}>
          <Avatar name={name} url={avatarUrl} sizePx={36} />
        </View>
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            {/* 名字在左（完整顯示）、獎銜在右同一列；空間不夠時獎銜縮短、太長用「…」 */}
            <Text style={{ fontSize: 13, fontWeight: "900", color: INK, flexShrink: 0, lineHeight: 15 }}>{name}</Text>
            {rank ? (
              <View style={{ flexShrink: 1, minWidth: 0, backgroundColor: "#ffb347", borderWidth: 1.5, borderColor: INK, borderRadius: 8, paddingHorizontal: 5 }}>
                <Text style={{ fontSize: 10, fontWeight: "900", color: INK }} numberOfLines={1} ellipsizeMode="tail">{rank}</Text>
              </View>
            ) : null}
          </View>
          <Text style={{ fontSize: 11, fontWeight: "900", color: INK, lineHeight: 13 }} numberOfLines={1}>{`${levelIcon(level)} Lv${level} ${levelTitle(level)}`}</Text>
          <View style={{ height: 7, marginTop: 3, borderRadius: 4, borderWidth: 1.5, borderColor: INK, backgroundColor: "#fff", overflow: "hidden" }}>
            <View style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`, height: "100%", backgroundColor: "#ffb347" }} />
          </View>
        </View>
      </View>
    </Squish>
  );
}

/**
 * 頂端工具列：頭像＋等級（杜杜龍 2026-12-02：等級跨課程累積、無上限；點頭像直接進「我的」，等級說明表在「我的」最上面）。
 * 經驗值與升級規則由後端算（GET /levels，規則由超級管理員在「我的」›管理›等級規則設定）。
 */
export type TopBarWho = { name: string; avatarUrl: string | null; level: number; /** 這一級已累積的經驗值與升級所需（進度條）。 */ into: number; need: number; rank?: string | null };
export function AdaTopBar({ title, sub, who, showTitle = true }: { title: string; sub?: ReactNode; who?: TopBarWho; total?: number; showTitle?: boolean }) {
  const insets = useSafeAreaInsets();
  const { me } = useSession();
  const { data: lv } = useData<LevelView>("/levels");
  const level = who ? who.level : (lv?.mine.level ?? 1);
  const into = who ? who.into / Math.max(1, who.need) : lv ? lv.mine.into / Math.max(1, lv.mine.need) : 0;
  const rank = who ? (who.rank ?? null) : (me?.rank ?? null);
  const shownName = who ? who.name : (me?.name || "我");
  useRegisterTopBar();
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 8, right: 8, top: insets.top + 6 }}>
      <View pointerEvents="box-none" style={{ flexDirection: "row", marginRight: 64 }}>
        <ProfileCard name={shownName} avatarUrl={who ? who.avatarUrl : me?.avatarUrl} level={level} progress={into} rank={rank} onPress={who ? undefined : () => router.push("/me")} label={who ? `${who.name}的資訊` : "頭像（我的）"} />
        <View pointerEvents="box-none" style={{ marginLeft: 6 }}>
          <MailButton />
        </View>
      </View>
      {showTitle ? (
        <View style={{ alignItems: "center", marginTop: 16 }} pointerEvents="none">
          <OutlinedText size={22}>{title}</OutlinedText>
          {sub}
        </View>
      ) : null}
    </View>
  );
}
