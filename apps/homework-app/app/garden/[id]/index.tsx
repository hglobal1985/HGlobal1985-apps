/**
 * 後花園（杜杜龍 2026-12-02，原「展覽館」）：整頁就是花園地圖，同一份作業的同學都在上面，不用點進去；
 * 可左右上下拖曳、放大縮小，分數高的花園最靠近中央的地球與萬國旗，一圈一圈往外擴張。
 * 老師標記的優秀作品在那位同學的花園有發光金星，點花園再點作品就能看。
 */
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COSMETICS, levelIcon, levelTitle, type GardenMember, type GardenView } from "@homework/contract";
import { useFullBleed } from "@/farm/ada-dock";
import { Squish } from "@/farm/fx";
import { GardenMap, MiniMap, type GardenMapHandle, type View3 } from "@/farm/garden-map";
import { gardenLayout } from "@homework/contract";
import { useApplyTheme } from "@/farm/themes";
import { useData } from "@/state/session";
import { Avatar, Empty, Loading, Note } from "@/kit";

const INK = "#4a3a5a";
const chip = { backgroundColor: "#fffdf0", borderWidth: 3, borderColor: INK, borderTopLeftRadius: 20, borderTopRightRadius: 10, borderBottomRightRadius: 18, borderBottomLeftRadius: 10 } as const;

function RoundBtn({ label, a11y, onPress, wide }: { label: string; a11y: string; onPress: () => void; wide?: boolean }) {
  return (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y}>
      <View style={[chip, { minWidth: 48, height: 48, paddingHorizontal: wide ? 12 : 0, alignItems: "center", justifyContent: "center", backgroundColor: "#fff2b8" }]}>
        <Text style={{ fontSize: wide ? 14 : 26, fontWeight: "900", color: INK }}>{label}</Text>
      </View>
    </Squish>
  );
}

export default function GardenPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useFullBleed();
  useApplyTheme("ada");
  const insets = useSafeAreaInsets();
  const g = useData<GardenView>(`/activities/${id}/garden`);
  const [box, setBox] = useState({ w: 390, h: 640 });
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<View3>({ tx: 0, ty: 0, z: 1 });
  const ctl = useRef<GardenMapHandle | null>(null);
  const members = g.data?.members ?? [];
  const mine = members.find((m) => m.mine) ?? null;
  const selected = members.find((m) => m.memberId === sel) ?? null;
  const layout = gardenLayout(members.length);
  const posOf = (m: GardenMember) => layout[members.indexOf(m)] ?? { x: 0, y: 0 };
  const onPick = useCallback((m: GardenMember | null) => setSel((cur) => (m && cur === m.memberId ? null : (m?.memberId ?? null))), []);
  // 選了花園就把它移到畫面中間（卡片在下方，所以稍微偏上）
  useEffect(() => {
    if (selected) ctl.current?.goTo(posOf(selected).x, posOf(selected).y);
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, backgroundColor: "#5fb04e" }} onLayout={(e) => { const w = Math.floor(e.nativeEvent.layout.width); const h = Math.floor(e.nativeEvent.layout.height); if (w > 50 && h > 50) setBox({ w, h }); }}>
      {!g.data ? (
        <View style={{ flex: 1, justifyContent: "center", padding: 24 }}>{g.error ? <Note tone="bad">{g.error}</Note> : <Loading />}</View>
      ) : !members.length && !g.data.teachers.length ? (
        <View style={{ flex: 1, justifyContent: "center", padding: 24 }}><Empty title="後花園還沒有人" note="同學加入這份作業後，花園就會出現在地球四周。" /></View>
      ) : (
        <>
          <GardenMap members={members} teachers={g.data.teachers} mineId={mine?.memberId ?? null} selected={sel} onPick={onPick} size={box} controlRef={ctl} onView={setView} />
          {/* 右下：進入花園（回中央花園）、我的花園（地圖移到我的花園）；已刪除放大縮小鈕（雙指或滾輪縮放） */}
          <View style={{ position: "absolute", right: 8, bottom: insets.bottom + 14, gap: 8, alignItems: "flex-end" }}>
            {/* 進入花園：有點選某位同學就進他的個人花園（唯讀），沒有點選或點到自己就進我的中央花園 */}
            <RoundBtn label="進入花園" wide a11y="進入點選的花園" onPress={() => router.push((selected && !selected.mine ? `/garden/${id}/${selected.memberId}` : `/activity/${id}`) as never)} />
            {mine ? <RoundBtn label="我的花園" wide a11y="回到我的花園" onPress={() => { setSel(null); ctl.current?.goTo(posOf(mine).x, posOf(mine).y, 1); }} /> : null}
          </View>
          {/* 小地圖（左下） */}
          <View style={{ position: "absolute", left: 8, bottom: insets.bottom + 14 }}>
            <MiniMap members={members} view={view} size={box} onGo={(x, y) => ctl.current?.goTo(x, y)} />
          </View>
          {selected ? <DetailCard id={id} m={selected} showScore={g.data.scoresVisible || selected.mine} onClose={() => setSel(null)} top={insets.top + 8} /> : null}
          {/* 沒有人被選時的小提示 */}
          {!selected ? (
            <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 4, alignItems: "center" }}>
              <Text style={{ fontSize: 11, fontWeight: "900", color: "#fff", textShadowColor: INK, textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } }}>拖曳移動・雙指縮放・點花園看詳細</Text>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

/** 點花園後浮出的詳細卡：名次升降、分數（有權限才顯示）、陪伴的小動物與裝飾、優秀作品（點了看作品）。本人的頭像點了到「我的」。 */
function DetailCard({ id, m, showScore, onClose, top }: { id: string; m: GardenMember; showScore: boolean; onClose: () => void; top: number }) {
  // 獎銜與中心來自會員中心（需要杜杜龍在中央「平台設定」勾選；沒有就不顯示）
  const info = useData<{ rank: string | null; center: string | null }>(`/activities/${id}/garden/${m.memberId}/profile`).data;
  const names = (ids: string[]) => ids.map((x) => COSMETICS.find((c) => c.id === x)?.name).filter(Boolean).join("、");
  const trend = m.prevPos == null || m.prevPos === m.pos ? null : m.pos < m.prevPos ? `▲ 上升 ${m.prevPos - m.pos} 名` : `▼ 下降 ${m.pos - m.prevPos} 名`;
  return (
    <View style={[chip, { position: "absolute", left: 72, right: 72, top, padding: 10, gap: 8, maxHeight: 300 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Pressable onPress={m.mine ? () => router.push("/me") : undefined} accessibilityRole={m.mine ? "button" : undefined} accessibilityLabel={m.mine ? "我的頭像，前往我的" : `${m.name}的頭像`}>
          <View style={{ borderWidth: 3, borderColor: m.mine ? "#3d8bf2" : INK, borderRadius: 30, overflow: "hidden" }}>
            <Avatar name={m.name} url={m.avatarUrl} sizePx={52} />
          </View>
        </Pressable>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 18, fontWeight: "900", color: INK }}>{m.mine ? `我・${m.name}` : m.name}</Text>
          <Text style={{ fontSize: 13, fontWeight: "800", color: INK }}>
            {`第 ${m.pos} 名`}
            {trend ? <Text style={{ color: m.pos < (m.prevPos ?? 0) ? "#2f9e44" : "#e03131" }}>{`　${trend}`}</Text> : null}
            {showScore && m.total != null ? `　${m.total} 分` : ""}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "900", color: INK }}>{`${levelIcon(m.level)} Lv${m.level}・${levelTitle(m.level)}`}</Text>
          {info?.rank || info?.center ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
              {info.rank ? <View style={{ backgroundColor: "#ffb347", borderWidth: 1.5, borderColor: INK, borderRadius: 8, paddingHorizontal: 6 }}><Text style={{ fontSize: 11, fontWeight: "900", color: INK }}>{info.rank}</Text></View> : null}
              {info.center ? <View style={{ backgroundColor: "#cfe4ff", borderWidth: 1.5, borderColor: INK, borderRadius: 8, paddingHorizontal: 6 }}><Text numberOfLines={1} style={{ fontSize: 11, fontWeight: "900", color: INK }}>{info.center}</Text></View> : null}
            </View>
          ) : null}
          <Text numberOfLines={2} style={{ fontSize: 12, fontWeight: "700", color: INK, opacity: 0.75 }}>
            {[m.groupName ?? "", m.isLeader ? "組長" : m.isVice ? "副組長" : "", m.pet ? `陪伴：${names([m.pet])}` : "", m.decos.length ? `裝飾：${names(m.decos)}` : ""].filter(Boolean).join("　")}
          </Text>
        </View>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="收起" hitSlop={10} style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: "#ff6f91", borderWidth: 3, borderColor: "#b8345a", alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 18, fontWeight: "900", color: "#fff" }}>✕</Text>
        </Pressable>
      </View>
      {m.picks.length ? (
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 13, fontWeight: "900", color: "#b8860b" }}>★ 老師標記的優秀作品（點一下欣賞）</Text>
          {m.picks.map((p) => (
            <Pressable key={p.submissionId} onPress={() => router.push(`/sub/${p.submissionId}` as never)} accessibilityRole="button" accessibilityLabel={`欣賞作品：${p.itemName}`} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff3a8", borderWidth: 3, borderColor: INK, borderRadius: 14, paddingHorizontal: 10 }}>
              <Text style={{ fontSize: 20 }}>🏆</Text>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontWeight: "900", color: INK }}>{`${p.itemName}・${p.lessonTitle}`}</Text>
              <Text style={{ fontSize: 18, fontWeight: "900", color: INK }}>›</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
