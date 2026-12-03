/** 交誼廳「我要交作業」面板（從 ada-hall.tsx 拆出，杜杜龍 2026-12-03，內容不變）。 */
import { router } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { type ActivityCard, type ExploreCard } from "@homework/contract";
import { NewActivity } from "@/features/new-activity";
import { setFarmTheme } from "@/farm/themes";
import { FarmPanel, GameText, Mci } from "@/farm/ui";
import { useData, useSession } from "@/state/session";
import { Btn, Chip, Empty, Field, Loading, Note, T } from "@/kit";


/** 「切換課程」視窗：列出我所有的作業，點一門就換成那門作業的交誼廳（金幣、任務、小屋、排行都跟著換）。班主任／助教還有批改與管理入口。 */
export function SwitchActivity({ current, go, onClose }: { current: string; go: (path: string) => void; onClose: () => void }) {
  const { me } = useSession();
  const home = useData<ActivityCard[]>("/home");
  const [adding, setAdding] = useState(false);
  // 全部課程（所有登入的人都看得到；杜杜龍 2026-12-02）：最上方可搜尋名稱、編號、主辦單位；點課程進「課程介紹」，在那裡輸入課程密碼加入
  const all = useData<ExploreCard[]>("/explore");
  const [q, setQ] = useState("");
  const kw = q.trim().toLowerCase();
  const others = (all.data ?? []).filter((x) => (kw ? [x.title, x.host ?? "", String(x.shortNo), x.summary].some((t) => t.toLowerCase().includes(kw)) : !x.joined));
  const mine = kw ? home.data?.filter((a) => a.title.toLowerCase().includes(kw) || String(a.shortNo) === kw) : home.data;
  const explore = (x: ExploreCard) => {
    onClose();
    setTimeout(() => router.push(`/explore/${x.id}` as never), 320);
  };
  if (!home.data) return home.error ? <Note tone="bad">{home.error}</Note> : <Loading />;
  const open = (a: ActivityCard) => {
    // 點一門作業＝進那門作業的「中央花園」（藍天、建築物、一塊塊花圃那一頁，杜杜龍 2026-12-02）；點建築物回交誼廳
    setFarmTheme(a.theme);
    onClose();
    setTimeout(() => router.replace(`/activity/${a.id}` as never), 320);
  };
  const statusText = (a: ActivityCard) => (a.status === "draft" ? "草稿" : a.status === "closed" ? "已結束" : "進行中");
  return (
    <>
      <Field value={q} onChangeText={setQ} placeholder="🔍 搜尋全部課程（名稱、編號、主辦單位）" returnKeyType="search" autoCorrect={false} />
      {!home.data.length && !kw ? <Empty title="還沒有作業" note="請點助教給你的加入連結，或從下方「其他課程」輸入課程密碼加入。" /> : null}
      {mine?.map((a) => {
        const teacher = a.role !== "student";
        return (
          <FarmPanel key={a.id} tone={a.id === current ? "wood" : undefined} onPress={() => open(a)} gap={6}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: "#7fd1ff", borderWidth: 3, borderColor: "#4a3a5a", alignItems: "center", justifyContent: "center" }}>
                <Mci name="book-open-page-variant" size={26} color="#4a3a5a" />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <GameText size={16}>{a.title}</GameText>
                <T small muted>
                  {[statusText(a), teacher ? (a.role === "manager" ? "助教" : "班主任") : a.groupName ?? "尚未分組", teacher ? (a.toReview ? `待批改 ${a.toReview}` : "") : a.todo ? `待繳 ${a.todo}` : ""].filter(Boolean).join("・")}
                </T>
                {/* 標籤放在文字下方（杜杜龍 2026-12-02 截圖：標籤太寬把課程名稱擠成一字一行） */}
                <View style={{ flexDirection: "row", marginTop: 6 }}>
                  <Chip tone={a.id === current ? "ok" : "gold"} label={a.id === current ? "目前・進中央花園" : "進中央花園"} />
                </View>
              </View>
            </View>
            {(teacher || a.isLeader || a.isVice) ? (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {/* 批改的唯一入口（杜杜龍 2026-12-02）：班主任、助教、組長都從這顆按鈕進批改台 */}
                <Btn small flex={false} kind="grey" label={a.toReview ? `批改（${a.toReview}）` : "批改"} onPress={() => go(`/review/${a.id}`)} />
                {teacher ? <Btn small flex={false} kind="grey" label="名單與成績" onPress={() => go(`/scores/${a.id}`)} /> : null}
                {teacher ? <Btn small flex={false} kind="grey" label="設定" onPress={() => go(`/manage/${a.id}`)} /> : null}
              </View>
            ) : null}
          </FarmPanel>
        );
      })}
      {others.length ? <GameText size={16}>{kw ? "搜尋結果" : "其他課程"}</GameText> : kw && !mine?.length ? <Empty title="找不到符合的課程" note="換個關鍵字試試。" /> : null}
      {others.slice(0, 40).map((x) => (
        <FarmPanel key={x.id} onPress={() => explore(x)} gap={4}>
          <GameText size={16}>{x.title}</GameText>
          <T small muted>{[`${x.shortNo} 號`, x.host, x.startsOn ? `${x.startsOn}～${x.endsOn ?? ""}` : null].filter(Boolean).join("・")}</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
            {x.joined ? <Chip tone="ok" label="已加入" /> : x.status === "closed" ? <Chip label="已結束" /> : x.hasPassword ? <Chip tone="gold" label="輸入密碼加入" /> : <Chip label="用連結加入" />}
          </View>
        </FarmPanel>
      ))}
      {me?.superAdmin ? <Btn flex={false} icon="add-circle-outline" label="新增課程" onPress={() => setAdding(true)} /> : null}
      <NewActivity open={adding} onClose={() => setAdding(false)} onDone={(nid) => { setAdding(false); go(`/manage/${nid}`); }} />
    </>
  );
}
