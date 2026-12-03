/**
 * 後花園（杜杜龍 2026-12-03 改版）：不分課程，所有課程的所有人（學員、班主任、助教）都在同一張地圖上，不用先選課程。
 * 可左右上下拖曳、放大縮小；經驗值（跨所有課程累計）越高越靠近中央的地球，一圈一圈往外擴張。
 * 點一座花園＝名片：可下拉選課程（預設是完成度分數最高的課程）、下拉看老師推薦的優秀作品（綜合所有課程），再按「參觀他的花園」。
 */
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { COSMETICS, gardenLayout, levelIcon, levelTitle, type GlobalGardenMember, type GlobalGardenView } from "@homework/contract";
import { useFullBleed } from "@/farm/ada-dock";
import { Squish } from "@/farm/fx";
import { CrownIcon, DiamondIcon, GardenMap, MiniMap, type GardenMapHandle, type View3 } from "@/farm/garden-map";
import { useApplyTheme } from "@/farm/themes";
import { prefetch, useData } from "@/state/session";
import { Dropdown } from "@/ui/dropdown";
import { Avatar, Empty, flash, Loading, Note } from "@/kit";

const INK = "#4a3a5a";
const chip = { backgroundColor: "#fffdf0", borderWidth: 3, borderColor: INK, borderTopLeftRadius: 20, borderTopRightRadius: 10, borderBottomRightRadius: 18, borderBottomLeftRadius: 10 } as const;
type Info = { rank: string | null; center: string | null; diamond: boolean };

function RoundBtn({ label, a11y, onPress }: { label: string; a11y: string; onPress: () => void }) {
  return (
    <Squish onPress={onPress} accessibilityRole="button" accessibilityLabel={a11y}>
      <View style={[chip, { minWidth: 48, height: 48, paddingHorizontal: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#fff2b8" }]}>
        <Text style={{ fontSize: 14, fontWeight: "900", color: INK }}>{label}</Text>
      </View>
    </Squish>
  );
}

export default function GardenPage() {
  useFullBleed();
  useApplyTheme("ada");
  const insets = useSafeAreaInsets();
  const g = useData<GlobalGardenView>("/garden");
  // 獎銜與中心整批一開頁就載入（名片立刻有資料）
  const cards = useData<Record<string, Info>>("/garden/cards");
  const [box, setBox] = useState({ w: 390, h: 640 });
  const [sel, setSel] = useState<string | null>(null);
  const [view, setView] = useState<View3>({ tx: 0, ty: 0, z: 1 });
  const ctl = useRef<GardenMapHandle | null>(null);
  const members = g.data?.members ?? [];
  const mine = members.find((m) => m.mine) ?? null;
  const selected = members.find((m) => m.memberId === sel) ?? null;
  const layout = gardenLayout(members.length);
  const posOf = (m: GlobalGardenMember) => layout[members.indexOf(m)] ?? { x: 0, y: 0 };
  const diamonds = useMemo(() => new Set(members.filter((m) => cards.data?.[m.memberId]?.diamond === true).map((m) => m.memberId)), [members, cards.data]);
  const onPick = useCallback((m: GlobalGardenMember | null) => setSel((cur) => (m && cur === m.memberId ? null : (m?.memberId ?? null))), []);
  const closeCard = useCallback(() => setSel(null), []);
  // 點花園只開名片，不移動、不縮放地圖（杜杜龍 2026-12-03：維持目前的檢視與狀態）
  useEffect(() => {
    if (selected && !selected.mine) prefetch(`/garden/${selected.memberId}/country`);
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps
  // 先把「他的花園」那一頁的程式檔準備好（網頁版用到才下載）
  const first = members.find((m) => !m.mine && m.courses.length);
  useEffect(() => {
    if (Platform.OS !== "web" || !first) return;
    const t = setTimeout(() => {
      try {
        router.prefetch(`/garden/${first.courses[0]!.id}/${first.memberId}` as never);
      } catch {
        /* 預先載入失敗不影響使用 */
      }
    }, 600);
    return () => clearTimeout(t);
  }, [first?.memberId]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ flex: 1, backgroundColor: "#5fb04e" }} onLayout={(e) => { const w = Math.floor(e.nativeEvent.layout.width); const h = Math.floor(e.nativeEvent.layout.height); if (w > 50 && h > 50) setBox({ w, h }); }}>
      {!g.data ? (
        <View style={{ flex: 1, justifyContent: "center", padding: 24 }}>{g.error ? <Note tone="bad">{g.error}</Note> : <Loading />}</View>
      ) : !members.length ? (
        <View style={{ flex: 1, justifyContent: "center", padding: 24 }}><Empty title="後花園還沒有人" note="加入課程後，花園就會出現在地球四周。" /></View>
      ) : (
        <>
          <GardenMap members={members} diamonds={diamonds} mineId={mine?.memberId ?? null} selected={sel} onPick={onPick} onBackground={closeCard} size={box} controlRef={ctl} onView={setView} />
          <View style={{ position: "absolute", right: 8, bottom: insets.bottom + 14, gap: 8, alignItems: "flex-end" }}>
            {/* 預設是下拉選的課程（完成度分數最高的），沒點選任何人就提示先點 */}
            <RoundBtn label="我的花園" a11y="回到我的花園" onPress={() => { if (mine) { setSel(null); ctl.current?.goTo(posOf(mine).x, posOf(mine).y); } else flash("你還沒有花園", "加入課程後就會出現"); }} />
          </View>
          <View style={{ position: "absolute", left: 8, bottom: insets.bottom + 14 }}>
            <MiniMap members={members} view={view} size={box} onGo={(x, y) => ctl.current?.goTo(x, y)} />
          </View>
          {selected ? <DetailCard key={selected.memberId} m={selected} info={cards.data?.[selected.memberId]} loading={!cards.data && !cards.error} onClose={closeCard} top={insets.top + 8} /> : null}
          {!selected ? (
            <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: insets.bottom + 4, alignItems: "center" }}>
              <Text style={{ fontSize: 11, fontWeight: "900", color: "#fff", textShadowColor: INK, textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 } }}>拖曳移動・雙指縮放・點花園看名片</Text>
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

/** 點花園後的名片（靠左、右邊留給返回鈕）：頭像、名字（皇冠／鑽石）、等級、中心、課程下拉、優秀作品下拉、參觀鈕。 */
function DetailCard({ m, info, loading, onClose, top }: { m: GlobalGardenMember; info?: Info; loading: boolean; onClose: () => void; top: number }) {
  const names = (ids: string[]) => ids.map((x) => COSMETICS.find((c) => c.id === x)?.name).filter(Boolean).join("、");
  const [course, setCourse] = useState(m.courses[0]?.id ?? "");
  const [open, setOpen] = useState<"course" | "picks" | null>(null);
  const cur = m.courses.find((c) => c.id === course);
  const visit = () => {
    // 沒有課程的人也能進他的花園（空花圃，但有他的小動物、裝飾與等級）：網址用 none 代替課程編號
    if (!cur) return router.push(`/garden/none/${m.memberId}` as never);
    router.push((m.mine ? `/activity/${cur.id}` : `/garden/${cur.id}/${m.memberId}`) as never);
  };
  return (
    <View style={[chip, { position: "absolute", left: 8, right: 76, top, zIndex: 30 }]}>
     {/* 不用捲動容器：下拉選單要浮在名片之外的上層，不能被切掉（全站下拉規則） */}
     <View style={{ padding: 10, gap: 8 }}>
      <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="名片，點一下收起" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ borderWidth: 3, borderColor: m.mine ? "#3d8bf2" : INK, borderRadius: 30, overflow: "hidden" }}>
          <Avatar name={m.name} url={m.avatarUrl} sizePx={52} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {m.staff ? <CrownIcon w={24} /> : null}
            <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 18, fontWeight: "900", color: INK }}>{m.mine ? `我・${m.name}` : m.name}</Text>
            {info?.diamond ? <DiamondIcon w={20} /> : null}
          </View>
          <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: "900", color: INK }}>{`${levelIcon(m.level)} Lv${m.level}・${levelTitle(m.level)}`}</Text>
          {info?.center ? (
            <View style={{ alignSelf: "flex-start", backgroundColor: "#cfe4ff", borderWidth: 1.5, borderColor: INK, borderRadius: 8, paddingHorizontal: 6, marginTop: 2 }}>
              <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: "900", color: INK }}>{info.center}</Text>
            </View>
          ) : loading ? <Text style={{ fontSize: 11, fontWeight: "700", color: INK, opacity: 0.6 }}>中心載入中…</Text> : null}
          {m.pets.length || m.decos.length ? <Text numberOfLines={2} style={{ fontSize: 12, fontWeight: "700", color: INK, opacity: 0.75 }}>{[m.pets.length ? `陪伴：${names(m.pets)}` : "", m.decos.length ? `裝飾：${names(m.decos)}` : ""].filter(Boolean).join("　")}</Text> : null}
        </View>
      </Pressable>
      {m.courses.length ? (
        <Dropdown flow label={`課程：${cur?.title ?? ""}${cur ? `（${cur.score} 分）` : ""}`} value={course} options={m.courses.map((c, i) => ({ value: c.id, label: `${c.title}（${c.score} 分）${i === 0 ? "・分數最高" : ""}` }))} open={open === "course"} onOpenChange={(o) => setOpen(o ? "course" : null)} onPick={(v) => { setCourse(v); setOpen(null); }} />
      ) : <Text style={{ fontSize: 13, fontWeight: "800", color: INK, opacity: 0.7 }}>還沒有參加任何課程</Text>}
      {m.picks.length ? (
        <Dropdown flow label={`★ 老師推薦的優秀作品（${m.picks.length}）`} value="" options={m.picks.map((p) => ({ value: p.submissionId, label: `🏆 ${p.itemName}・${p.lessonTitle}・${p.courseTitle}` }))} open={open === "picks"} onOpenChange={(o) => setOpen(o ? "picks" : null)} onPick={(v) => router.push(`/sub/${v}` as never)} />
      ) : null}
      <RoundBtn label={m.mine ? "進入我的花園" : "參觀他的花園"} a11y={m.mine ? "進入我的花園" : "參觀他的花園"} onPress={visit} />
     </View>
    </View>
  );
}
