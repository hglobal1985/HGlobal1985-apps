/**
 * 後花園（杜杜龍 2026-12-02，原「展覽館」）：整頁就是花園地圖，同一份作業的同學都在上面，不用點進去；
 * 可左右上下拖曳、放大縮小，分數高的花園最靠近中央的地球與萬國旗，一圈一圈往外擴張。
 * 班主任標記的優秀作品在那位同學的花園有發光金星，點花園再點作品就能看。
 */
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COSMETICS, levelIcon, levelTitle, type GardenMember, type GardenTeacher, type GardenView } from "@homework/contract";
import { useFullBleed } from "@/farm/ada-dock";
import { Squish } from "@/farm/fx";
import { GardenMap, MiniMap, type GardenMapHandle, type View3 } from "@/farm/garden-map";
import { gardenLayout } from "@homework/contract";
import { useApplyTheme } from "@/farm/themes";
import { prefetch, useData } from "@/state/session";
import { Avatar, Empty, flash, Loading, Note } from "@/kit";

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
  // 獎銜與中心整批一開頁就載入（資訊卡立刻有資料；杜杜龍 2026-12-02：以前點了才查，很慢又時有時無）
  const cards = useData<Record<string, { rank: string | null; center: string | null }>>(`/activities/${id}/garden/cards`);
  // 先把「他的花園」那一頁準備好（杜杜龍 2026-12-02 回報：第一次按「參觀他的花園」一片空白等很久）：
  // 網頁版那一頁的程式檔用到才下載，作業資料也還沒讀；進後花園稍後就背景載好，點選某位同學時再預讀他的國家資料。
  const firstOther = g.data?.members.find((m) => !m.mine)?.memberId ?? g.data?.members[0]?.memberId;
  useEffect(() => {
    prefetch(`/activities/${id}`);
    if (Platform.OS !== "web" || !firstOther) return;
    const t = setTimeout(() => {
      try {
        router.prefetch(`/garden/${id}/${firstOther}` as never);
      } catch {
        /* 預先載入失敗不影響使用 */
      }
    }, 600);
    return () => clearTimeout(t);
  }, [id, firstOther]);
  const [selT, setSelT] = useState<string | null>(null);
  const [box, setBox] = useState({ w: 390, h: 640 });
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<View3>({ tx: 0, ty: 0, z: 1 });
  const ctl = useRef<GardenMapHandle | null>(null);
  const members = g.data?.members ?? [];
  const mine = members.find((m) => m.mine) ?? null;
  const selected = members.find((m) => m.memberId === sel) ?? null;
  const layout = gardenLayout(members.length);
  const posOf = (m: GardenMember) => layout[members.indexOf(m)] ?? { x: 0, y: 0 };
  // 班主任的獎銜來自整批預載的 cards（後端的地圖資料不等中央查詢）
  const teachersMerged = (g.data?.teachers ?? []).map((t) => ({ ...t, rank: cards.data?.[t.memberId]?.rank ?? t.rank }));
  const selectedT = teachersMerged.find((t) => t.memberId === selT) ?? null;
  const onPick = useCallback((m: GardenMember | null) => {
    setSelT(null);
    setSel((cur) => (m && cur === m.memberId ? null : (m?.memberId ?? null)));
  }, []);
  const onPickTeacher = useCallback((t: GardenTeacher) => {
    setSel(null);
    setSelT((cur) => (cur === t.memberId ? null : t.memberId));
  }, []);
  const closeCard = useCallback(() => {
    setSel(null);
    setSelT(null);
  }, []);
  // 選了花園就把它移到畫面中間（卡片在下方，所以稍微偏上）
  useEffect(() => {
    if (selected && !selected.mine) prefetch(`/activities/${id}/garden/${selected.memberId}/country`);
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
          <GardenMap members={members} teachers={teachersMerged} mineId={mine?.memberId ?? null} selected={sel ?? selT} onPick={onPick} onPickTeacher={onPickTeacher} onBackground={closeCard} size={box} controlRef={ctl} onView={setView} />
          {/* 右下：進入花園（回中央花園）、我的花園（地圖移到我的花園）；已刪除放大縮小鈕（雙指或滾輪縮放） */}
          <View style={{ position: "absolute", right: 8, bottom: insets.bottom + 14, gap: 8, alignItems: "flex-end" }}>
            {/* 進入花園：有點選某位同學就進他的個人花園（唯讀），沒有點選或點到自己就進我的中央花園 */}
            <RoundBtn label="參觀他的花園" wide a11y="參觀點選的同學的花園" onPress={() => (selected ? router.push((selected.mine ? `/activity/${id}` : `/garden/${id}/${selected.memberId}`) as never) : flash("先點一座同學的花園", "點了花園再按「參觀他的花園」"))} />
            {mine ? <RoundBtn label="我的花園" wide a11y="回到我的花園" onPress={() => { setSel(null); ctl.current?.goTo(posOf(mine).x, posOf(mine).y, 1); }} /> : null}
          </View>
          {/* 小地圖（左下） */}
          <View style={{ position: "absolute", left: 8, bottom: insets.bottom + 14 }}>
            <MiniMap members={members} view={view} size={box} onGo={(x, y) => ctl.current?.goTo(x, y)} />
          </View>
          {selected ? <DetailCard m={selected} info={cards.data?.[selected.memberId]} loading={!cards.data && !cards.error} showScore={g.data.scoresVisible || selected.mine} onClose={closeCard} top={insets.top + 8} /> : null}
          {selectedT ? <TeacherCard t={selectedT} info={cards.data?.[selectedT.memberId]} loading={!cards.data && !cards.error} onClose={closeCard} top={insets.top + 8} /> : null}
          {/* 沒有人被選時的小提示 */}
          {!selected && !selectedT ? (
            <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 4, alignItems: "center" }}>
              <Text style={{ fontSize: 11, fontWeight: "900", color: "#fff", textShadowColor: INK, textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } }}>拖曳移動・雙指縮放・點花園看詳細</Text>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

const badge = (text: string, bg: string) => (
  <View style={{ backgroundColor: bg, borderWidth: 1.5, borderColor: INK, borderRadius: 8, paddingHorizontal: 6 }}>
    <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: "900", color: INK }}>{text}</Text>
  </View>
);
/** 資訊卡外框：靠左對齊（右邊留給返回鈕）、沒有 ✕——點卡片任何地方就收起（杜杜龍 2026-12-02）。 */
function CardShell({ top, onClose, children }: { top: number; onClose: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="資訊卡，點一下收起" style={[chip, { position: "absolute", left: 8, right: 76, top, padding: 10, gap: 8, maxHeight: 300, alignItems: "stretch" }]}>
      {children}
    </Pressable>
  );
}
/** 名字在左、獎銜在右同一行：名字一定完整顯示，空間不夠時獎銜縮短、太長用「…」（杜杜龍 2026-12-02）。 */
function NameRow({ name, rank }: { name: string; rank?: string | null }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Text style={{ flexShrink: 0, fontSize: 18, fontWeight: "900", color: INK }}>{name}</Text>
      {rank ? (
        <View style={{ flexShrink: 1, minWidth: 0, backgroundColor: "#ffb347", borderWidth: 1.5, borderColor: INK, borderRadius: 8, paddingHorizontal: 6 }}>
          <Text numberOfLines={1} ellipsizeMode="tail" style={{ fontSize: 11, fontWeight: "900", color: INK }}>{rank}</Text>
        </View>
      ) : null}
    </View>
  );
}
/** 獎銜與中心的標籤列（整批資料還沒載好時顯示「載入中」）。 */
function Badges({ info, loading }: { info?: { rank: string | null; center: string | null }; loading: boolean }) {
  if (info?.center) {
    return (
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 2 }}>
        {info.center ? badge(info.center, "#cfe4ff") : null}
      </View>
    );
  }
  return loading && !info?.rank ? <Text style={{ fontSize: 11, fontWeight: "700", color: INK, opacity: 0.6 }}>獎銜與中心載入中…</Text> : null;
}

/** 點花園後浮出的詳細卡：名次升降、分數（有權限才顯示）、等級、獎銜與中心、陪伴的小動物與裝飾、優秀作品。 */
function DetailCard({ m, info, loading, showScore, onClose, top }: { m: GardenMember; info?: { rank: string | null; center: string | null }; loading: boolean; showScore: boolean; onClose: () => void; top: number }) {
  const names = (ids: string[]) => ids.map((x) => COSMETICS.find((c) => c.id === x)?.name).filter(Boolean).join("、");
  const trend = m.prevPos == null || m.prevPos === m.pos ? null : m.pos < m.prevPos ? `▲ 上升 ${m.prevPos - m.pos} 名` : `▼ 下降 ${m.pos - m.prevPos} 名`;
  return (
    <CardShell top={top} onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ borderWidth: 3, borderColor: m.mine ? "#3d8bf2" : INK, borderRadius: 30, overflow: "hidden" }}>
          <Avatar name={m.name} url={m.avatarUrl} sizePx={52} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <NameRow name={m.mine ? `我・${m.name}` : m.name} rank={info?.rank} />
          <Text style={{ fontSize: 13, fontWeight: "800", color: INK, textAlign: "left" }}>
            {`第 ${m.pos} 名`}
            {trend ? <Text style={{ color: m.pos < (m.prevPos ?? 0) ? "#2f9e44" : "#e03131" }}>{`　${trend}`}</Text> : null}
            {showScore && m.total != null ? `　${m.total} 分` : ""}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "900", color: INK }}>{`${levelIcon(m.level)} Lv${m.level}・${levelTitle(m.level)}`}</Text>
          <Badges info={info} loading={loading} />
          <Text numberOfLines={2} style={{ fontSize: 12, fontWeight: "700", color: INK, opacity: 0.75 }}>
            {[m.groupName ?? "", m.isLeader ? "組長" : m.isVice ? "副組長" : "", m.pets.length ? `陪伴：${names(m.pets)}` : "", m.decos.length ? `裝飾：${names(m.decos)}` : ""].filter(Boolean).join("　")}
          </Text>
        </View>
      </View>
      {m.picks.length ? (
        <View style={{ gap: 6 }}>
          <Text style={{ fontSize: 13, fontWeight: "900", color: "#b8860b" }}>★ 班主任標記的優秀作品（點一下欣賞）</Text>
          {m.picks.map((p) => (
            <Pressable key={p.submissionId} onPress={() => router.push(`/sub/${p.submissionId}` as never)} accessibilityRole="button" accessibilityLabel={`欣賞作品：${p.itemName}`} style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff2b8", borderWidth: 2.5, borderColor: INK, borderRadius: 12, paddingHorizontal: 10 }}>
              <Text style={{ fontSize: 20 }}>🏆</Text>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, fontWeight: "900", color: INK }}>{`${p.itemName}・${p.lessonTitle}`}</Text>
              <Text style={{ fontSize: 18, fontWeight: "900", color: INK }}>›</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </CardShell>
  );
}

/** 班主任的資訊卡（點班主任頭像；規格同學員：頭像、名字、獎銜、中心）。 */
function TeacherCard({ t, info, loading, onClose, top }: { t: GardenTeacher; info?: { rank: string | null; center: string | null }; loading: boolean; onClose: () => void; top: number }) {
  const merged = { rank: t.rank ?? info?.rank ?? null, center: info?.center ?? null };
  return (
    <CardShell top={top} onClose={onClose}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ borderWidth: 3, borderColor: "#ffb300", borderRadius: 30, overflow: "hidden" }}>
          <Avatar name={t.name} url={t.avatarUrl} sizePx={52} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <NameRow name={`${t.name} 班主任`} rank={merged.rank} />
          <Text style={{ fontSize: 13, fontWeight: "800", color: INK, textAlign: "left" }}>👑 班主任</Text>
          <Badges info={merged} loading={loading && !merged.rank} />
        </View>
      </View>
    </CardShell>
  );
}
