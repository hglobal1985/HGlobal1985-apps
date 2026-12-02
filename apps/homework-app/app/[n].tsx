import { useLocalSearchParams } from "expo-router";
import type { ActivityCard } from "@homework/contract";
import { noteCourse } from "@/farm/ada-dock";
import { CourseHall } from "@/farm/ada-hall";
import { useData } from "@/state/session";
import { Empty, Loading, Note, Screen } from "@/kit";

/**
 * 課程短網址（杜杜龍 2026-12-02）：`/1`、`/2`… 純數字課程編號（從 1 開始，位數自動增加），進該課程的交誼廳。
 * 只找得到「我加入的課程」（沒加入、等核准或編號不存在都顯示找不到）。第一頁 `/` 則是上次進入的課程（見 app/(tabs)/index.tsx）。
 */
export default function CoursePage() {
  const { n } = useLocalSearchParams<{ n: string }>();
  const { data, error } = useData<ActivityCard[]>("/home");
  if (!data) return <Screen title="課程">{error ? <Note tone="bad">{error}</Note> : <Loading />}</Screen>;
  const a = /^\d{1,9}$/.test(n) ? data.find((x) => x.shortNo === Number(n) && !x.pending) : data.find((x) => x.id === n && !x.pending);
  if (!a) return <Screen title="課程"><Empty title="找不到這門課程" note="請確認網址，或到首頁用「切換課程」選擇你加入的課程。" /></Screen>;
  noteCourse(a.id, a.shortNo);
  return <CourseHall id={a.id} />;
}
