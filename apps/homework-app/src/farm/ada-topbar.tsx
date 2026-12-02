/**
 * 亞達城的「頂端工具列」元件（杜杜龍 2026-12-02）：花園首頁與交誼廳共用，永遠在最上面、位置與長相完全相同。
 * - 左邊：頭像＋獎銜（橘色小標）＋暱稱＋等級條（按了開「我的等級」詳細說明）；沒有金幣、沒有星星數。
 * - 中間置中：作業大標題＋「Lv・稱號」這一組只在中央大花園（首頁）顯示，交誼廳等其他頁面不顯示（showTitle＝false）。
 * - 右邊的按鈕由 AdaDock 負責（花園首頁＝老師回覆，其他頁＝關閉 ✕），這裡只為它留位置。
 */
import { router } from "expo-router";
import { Text, View, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useState } from "react";
import { LEVEL_TITLES, levelTitle, type LevelView } from "@homework/contract";
import { Avatar, Btn, Sheet, T } from "@/kit";
import { useData, useSession } from "@/state/session";
import { Squish } from "./fx";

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

/**
 * 頂端工具列：頭像＋等級（杜杜龍 2026-12-02：等級改成跨課程累積、無上限；點頭像開「我的等級」詳細說明，裡面有前往「我的」的按鈕）。
 * 經驗值與升級規則由後端算（GET /levels，規則由超級管理員在「我的」›管理›等級規則設定）。
 */
export function AdaTopBar({ title, showTitle = true }: { title: string; total?: number; showTitle?: boolean }) {
  const insets = useSafeAreaInsets();
  const { me } = useSession();
  const { data: lv } = useData<LevelView>("/levels");
  const [open, setOpen] = useState(false);
  const level = lv?.mine.level ?? 1;
  const into = lv ? lv.mine.into / Math.max(1, lv.mine.need) : 0;
  const rank = me?.rank ?? null;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", left: 8, right: 8, top: insets.top + 6 }}>
      <View style={{ flexDirection: "row", marginRight: 64 }}>
        <Squish onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel="頭像與等級，點一下看詳細" style={{ flexShrink: 1 }}>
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
                <Text style={{ fontSize: 12, fontWeight: "900", color: INK }}>{`Lv${level}`}</Text>
                <View style={{ width: 44, height: 8, borderRadius: 4, borderWidth: 2, borderColor: INK, backgroundColor: "#fff", overflow: "hidden" }}>
                  <View style={{ width: `${Math.round(Math.min(1, into) * 100)}%`, height: "100%", backgroundColor: "#ffb347" }} />
                </View>
              </View>
            </View>
          </View>
        </Squish>
      </View>
      {showTitle ? (
        <View style={{ alignItems: "center", marginTop: 4 }} pointerEvents="none">
          <OutlinedText size={22}>{title}</OutlinedText>
          <OutlinedText size={11} color="#fff7c2">{`Lv${level}・${levelTitle(level)}`}</OutlinedText>
        </View>
      ) : null}
      <LevelSheet open={open} onClose={() => setOpen(false)} lv={lv} />
    </View>
  );
}

function LevelSheet({ open, onClose, lv }: { open: boolean; onClose: () => void; lv: LevelView | null }) {
  const { me } = useSession();
  if (!lv) return <Sheet open={open} onClose={onClose} title="我的等級"><T>讀取中…</T></Sheet>;
  const m = lv.mine;
  const r = lv.rules;
  const pct = Math.round(Math.min(1, m.into / Math.max(1, m.need)) * 100);
  return (
    <Sheet open={open} onClose={onClose} title="我的等級" footer={<Btn label="前往「我的」" onPress={() => { onClose(); router.push("/me"); }} />}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ borderWidth: 3, borderColor: INK, borderRadius: 34, overflow: "hidden" }}>
          <Avatar name={me?.name ?? "我"} url={me?.avatarUrl} sizePx={60} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 26, fontWeight: "900", color: INK }}>{`Lv${m.level}`}</Text>
          <Text style={{ fontSize: 14, fontWeight: "800", color: INK }}>{levelTitle(m.level)}</Text>
        </View>
      </View>
      <View style={{ height: 16, borderRadius: 8, borderWidth: 2.5, borderColor: INK, backgroundColor: "#fff", overflow: "hidden" }}>
        <View style={{ width: `${pct}%`, height: "100%", backgroundColor: "#ffb347" }} />
      </View>
      <T bold>{`經驗 ${m.xp}（這一級 ${m.into} / ${m.need}），再 ${m.next - m.xp} 就升到 Lv${m.level + 1}`}</T>
      <T small muted>{`累積：已評分 ${m.points} 分、已繳交 ${m.submitted} 項（所有課程一起算）`}</T>
      <T small>{`等級是所有課程共用、一路累積、沒有上限。每得 1 分 ＋${r.pointXp} 經驗，每繳交 1 項作業 ＋${r.submitXp} 經驗；Lv1 升 Lv2 需要 ${r.firstStep} 經驗，之後每一級多 ${r.stepGrow}。`}</T>
      <T small muted>{`稱號：${LEVEL_TITLES.map(([n, t]) => `Lv${n} ${t}`).join("、")}`}</T>
    </Sheet>
  );
}
