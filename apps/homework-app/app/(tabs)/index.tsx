/**
 * 進 App 的第一頁，網址就是 `/`（杜杜龍 2026-12-02）：直接顯示「上次進入的課程」的交誼廳（網址不變）；多門課程在交誼廳裡用「切換課程」選。
 * 沒有課程（還沒加入）才停在這裡，說明怎麼加入。
 */
import { useEffect, useState } from "react";
import type { ActivityCard } from "@homework/contract";
import { getLastActivity, noteCourse } from "@/farm/ada-dock";
import { CourseHall } from "@/farm/ada-hall";
import { setFarmTheme } from "@/farm/themes";
import { useData } from "@/state/session";
import { Loading, Screen, LoadFail } from "@/kit";

/** 該進哪一份：上次進入的（還在）→ 進行中的學員作業 → 第一份。 */
export function pickActivity(list: ActivityCard[], last: string | null): ActivityCard | null {
  const usable = list;
  return usable.find((a) => a.id === last) ?? usable.find((a) => a.status === "open" && a.role === "student") ?? usable.find((a) => a.status === "open") ?? usable[0] ?? null;
}

export default function Entry() {
  const { data, loading, error } = useData<ActivityCard[]>("/home");
  const [last, setLast] = useState<string | null | undefined>(undefined);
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
  // 還在讀取：先顯示讀取畫面；讀完沒有課程：一樣顯示交誼廳（只能選課程加入）
  if ((loading && !data) || (data && last === undefined) || (error && !data)) {
    return (
      <Screen title="寰宇繳作業系統" back={false}>
        {error && !data ? <LoadFail message={error} /> : <Loading />}
      </Screen>
    );
  }
  return <CourseHall id={null} />;
}
