/**
 * 進 App 的第一頁，網址就是 `/`（杜杜龍 2026-12-02）：直接顯示「上次進入的課程」的交誼廳（網址不變）；多門課程在交誼廳裡用「切換課程」選。
 * 沒有課程（還沒加入、或等核准）才停在這裡，說明怎麼加入。
 */
import { router } from "expo-router";
import { useEffect, useState } from "react";
import type { ActivityCard } from "@homework/contract";
import { getLastActivity, noteCourse } from "@/farm/ada-dock";
import { CourseHall } from "@/farm/ada-hall";
import { setFarmTheme } from "@/farm/themes";
import { NewActivity } from "@/features/new-activity";
import { useData, useSession } from "@/state/session";
import { Btn, Empty, Loading, Note, Screen } from "@/kit";

/** 該進哪一份：上次進入的（還在、不是等核准）→ 進行中的學員作業 → 第一份。 */
export function pickActivity(list: ActivityCard[], last: string | null): ActivityCard | null {
  const usable = list.filter((a) => !a.pending);
  return usable.find((a) => a.id === last) ?? usable.find((a) => a.status === "open" && a.role === "student") ?? usable.find((a) => a.status === "open") ?? usable[0] ?? null;
}

export default function Entry() {
  const { me } = useSession();
  const { data, loading, error } = useData<ActivityCard[]>("/home");
  const [last, setLast] = useState<string | null | undefined>(undefined);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    void getLastActivity().then(setLast);
  }, []);
  const pick = data && last !== undefined ? pickActivity(data, last) : null;
  // 第一頁（網址就是 /）：直接在這裡畫「上次進入的課程」的交誼廳，網址不變（杜杜龍 2026-12-02）
  useEffect(() => {
    if (pick) {
      setFarmTheme(pick.theme);
      noteCourse(pick.id, pick.shortNo);
    }
  }, [pick]);
  if (pick) return <CourseHall id={pick.id} />;
  const waiting = (data ?? []).filter((a) => a.pending);
  return (
    <Screen title="寰宇繳作業系統" back={false} right={me?.superAdmin ? <Btn small flex={false} label="＋新增作業" onPress={() => setAdding(true)} /> : undefined}>
      {(loading && !data) || (data && last === undefined) ? <Loading /> : null}
      {error && !data ? <Note tone="bad">{error}</Note> : null}
      {data && !pick && last !== undefined ? (
        <>
          {waiting.map((a) => <Note key={a.id} tone="wait">{`「${a.title}」已送出加入申請，等管理員核准；核准後會通知你。`}</Note>)}
          <Empty title="目前沒有作業" note="請點作業管理員給你的加入連結，加入後就會直接進到交誼廳。" />
          <Btn kind="grey" flex={false} label="我的" onPress={() => router.push("/me")} />
        </>
      ) : null}
      <NewActivity open={adding} onClose={() => setAdding(false)} onDone={(id) => { setAdding(false); router.push(`/manage/${id}`); }} />
    </Screen>
  );
}
