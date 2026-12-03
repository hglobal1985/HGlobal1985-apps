/** 交誼廳「排行」「小屋」面板與課程下拉（從 ada-hall.tsx 拆出，杜杜龍 2026-12-03，內容不變）。 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { type ActivityCard, type ActivityView, type ExploreCard, type RankView } from "@homework/contract";
import { Sprite } from "@/farm/sprite";
import { Coin, FarmPanel, GameText, Mci } from "@/farm/ui";
import { useData } from "@/state/session";
import { GroupRewardSheet, RewardChips } from "@/features/reward";
import { Dropdown } from "@/ui/dropdown";
import { Btn, Empty, Loading, Note, Progress, T } from "@/kit";
import { MyHouse } from "@/farm/hall-house";

/** 課程下拉（杜杜龍 2026-12-02）：排行、小屋會列出所有課程的內容，所以可以點開下拉選要看哪一門課程（預設是目前這門）。 */
/** 小屋與排行共用：放大鏡圖示＋課程下拉選單（杜杜龍 2026-12-03）；選了課程，內容直接顯示在下方同一頁，不另開視窗。 */
function CoursePicker({ value, onChange, list }: { value: string; onChange: (id: string) => void; list: { id: string; title: string }[] }) {
  const [open, setOpen] = useState(false);
  const cur = list.find((a) => a.id === value);
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8, zIndex: 20 }}>
      <View style={{ height: 40, justifyContent: "center" }}><Mci name="magnify" size={28} color="#4a3a5a" /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Dropdown flow label={cur?.title ?? "選擇課程"} value={value} options={list.map((a) => ({ value: a.id, label: a.title }))} open={open} onOpenChange={setOpen} onPick={(v) => { onChange(v); setOpen(false); }} />
      </View>
    </View>
  );
}

/** 小屋、排行的共同外框：預設選目前的課程（沒有就選第一門）；沒加入任何課程就提示。 */
function CourseView({ id, children }: { id: string; children: (sel: string) => ReactNode }) {
  const home = useData<ActivityCard[]>("/home");
  const [pick, setPick] = useState(id);
  if (!home.data) return home.error ? <Note tone="bad">{home.error}</Note> : <Loading />;
  if (!home.data.length) return <Empty title="還沒有加入課程" note="加入課程後，這裡就看得到你的小屋與排行。" />;
  const sel = home.data.some((a) => a.id === pick) ? pick : home.data[0]!.id;
  return (
    <>
      <CoursePicker value={sel} onChange={setPick} list={home.data} />
      {children(sel)}
    </>
  );
}

/** 排行榜開放給所有人（杜杜龍 2026-12-03）：課程下拉列出全部公開課程（我參加的排前面），不用加入也能看。 */
export function RankPanel({ id }: { id: string }) {
  const home = useData<ActivityCard[]>("/home");
  const all = useData<ExploreCard[]>("/explore");
  const [pick, setPick] = useState(id);
  if (!home.data || !all.data) return home.error || all.error ? <Note tone="bad">{home.error ?? all.error}</Note> : <Loading />;
  const mine = new Set(home.data.map((a) => a.id));
  const list = [...home.data.map((a) => ({ id: a.id, title: a.title })), ...all.data.filter((x) => !mine.has(x.id)).map((x) => ({ id: x.id, title: x.title }))];
  if (!list.length) return <Empty title="還沒有課程" note="有課程之後，這裡就看得到排行榜。" />;
  const sel = list.some((a) => a.id === pick) ? pick : list[0]!.id;
  return (
    <>
      <CoursePicker value={sel} onChange={setPick} list={list} />
      <Rank key={sel} id={sel} />
    </>
  );
}

export function HousePanel({ id, go }: { id: string; go: (path: string) => void }) {
  return <CourseView id={id}>{(sel) => <HouseBody key={sel} id={sel} go={go} />}</CourseView>;
}
function HouseBody({ id, go }: { id: string; go: (path: string) => void }) {
  const act = useData<ActivityView>(`/activities/${id}`);
  return <MyHouse id={id} v={act.data} error={act.error} go={go} />;
}

function Rank({ id }: { id: string }) {
  const r = useData<RankView>(`/activities/${id}/ranking`);
  const act = useData<ActivityView>(`/activities/${id}`);
  const [editing, setEditing] = useState(false);
  if (!r.data) return r.error ? <Note tone="bad">{r.error}</Note> : <Loading />;
  const v = r.data;
  const teacher = !!act.data && act.data.role !== "student";
  return (
    <>
      <T small muted>{v.personal ? "這門課沒有分組，比的是個人成績分數。" : "小屋排行比的是全組的平均分數（全組成員成績分數加總÷人數）。"}{v.fundLesson ? `集資包是「${v.fundLesson}」：全組每個人每一項都出貨，就集滿一格。` : ""}</T>
      {v.groupRewards.length || teacher ? (
        <FarmPanel tone="wood" gap={6}>
          <GameText size={16}>組別獎勵</GameText>
          {v.groupRewards.length ? v.groupRewards.map((g) => (
            <View key={g.rank} style={{ gap: 4 }}>
              <T small bold>{`第 ${g.rank} 名的小屋，每位成員得到`}</T>
              <RewardChips reward={g.reward} />
            </View>
          )) : <T small muted>還沒有設定。班主任可以設定前幾名的小屋有什麼實體獎勵。</T>}
          {teacher ? <Btn small flex={false} kind="grey" label="設定組別獎勵" onPress={() => setEditing(true)} /> : null}
        </FarmPanel>
      ) : null}
      {teacher ? <GroupRewardSheet open={editing} id={id} rewards={v.groupRewards} onClose={() => setEditing(false)} onDone={() => void r.reload()} /> : null}
      {!v.houses.length && !v.personal?.length ? <Empty title={v.hidden > 0 ? "還沒有人上榜" : "還沒有小屋"} note={v.hidden > 0 ? "有分數之後，前 30% 會出現在這裡。" : "班主任建好分組後這裡就會出現。"} /> : null}
      {v.houses.map((h) => (
        <FarmPanel key={h.id} tone={h.mine ? "gold" : "cream"}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 36, alignItems: "center" }}><GameText size={24}>{h.rank}</GameText></View>
            <Sprite name="house" px={1} />
            <View style={{ flex: 1 }}>
              <GameText size={16}>{h.name}{h.mine ? "（我的小屋）" : ""}</GameText>
              <T tiny muted>{h.members} 位居民</T>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Coin size={24} /><GameText size={18}>{h.score}</GameText></View>
          </View>
          {h.reward ? (
            <>
              <T tiny bold>{`得到：`}</T>
              <RewardChips reward={h.reward} />
              {h.memberNames?.length ? <T tiny muted>{`成員：${h.memberNames.join("、")}`}</T> : null}
            </>
          ) : null}
          {h.fundTotal ? (
            <>
              <Progress value={h.fundDone / h.fundTotal} />
              <T tiny muted>{`集資包 ${h.fundDone} / ${h.fundTotal} 格`}</T>
            </>
          ) : null}
        </FarmPanel>
      ))}
      {v.personal ? (
        <>
          <GameText size={16}>個人排行</GameText>
          {v.personal.map((p) => (
            <FarmPanel key={`${p.rank}-${p.name}-${p.mine}`} tone={p.mine ? "gold" : "cream"} gap={0}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <GameText size={18}>{p.rank}</GameText>
                <T bold style={{ flex: 1 }}>{p.name}{p.mine ? "（我）" : ""}</T>
                <GameText size={16}>{p.total}</GameText>
              </View>
            </FarmPanel>
          ))}
        </>
      ) : null}
      {v.hidden > 0 ? <T small muted>{`只公開前 30% 的名次，其餘 ${v.hidden} 個名次不公開。`}</T> : null}
    </>
  );
}
