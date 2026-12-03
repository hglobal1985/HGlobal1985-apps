import { useLocalSearchParams } from "expo-router";
import type { ActivityView, GlobalGardenView, ItemCard, LessonView, MemberCourseView } from "@homework/contract";
import { AdaHome } from "@/farm/ada-home";
import { useApplyTheme } from "@/farm/themes";
import { useData } from "@/state/session";
import { Empty, Loading, Note, Screen } from "@/kit";

/**
 * 某位的某一門課程的個人花園（杜杜龍 2026-12-03：後花園名片選好課程後按「參觀他的花園」進來）：唯讀的中央花園——
 * 用他在這門課程的繳交狀態畫出花圃，沒有開始作業鈕、不顯示分數、不能進交誼廳。任何登入的人都能看。
 */
export default function MemberGarden() {
  const { id, member } = useLocalSearchParams<{ id: string; member: string }>();
  useApplyTheme("ada");
  const g = useData<GlobalGardenView>("/garden"); // 後花園已讀過，這裡直接用快取
  const none = id === "none"; // 還沒加入任何課程的人：空花圃，只有小動物、裝飾與等級
  const cv = useData<MemberCourseView>(none ? null : `/garden/${member}/course/${id}`);
  const ctry = useData<{ country: string | null }>(`/garden/${member}/country`);
  const cards = useData<Record<string, { rank: string | null; center: string | null }>>("/garden/cards");
  if (!g.data || (!none && !cv.data)) return <Screen title="花園">{g.error || cv.error ? <Note tone="bad">{g.error ?? cv.error}</Note> : <Loading />}</Screen>;
  const m = g.data.members.find((x) => x.memberId === member);
  if (!m) return <Screen title="花園"><Empty title="找不到這位的花園" /></Screen>;
  const cd: MemberCourseView = cv.data ?? { activity: { id: "", title: "", periodUnit: "堂", theme: "ada" }, lessons: [] };
  const lessons = cd.lessons.map((l): LessonView => ({
    id: l.id,
    title: l.title,
    dueAt: l.dueAt,
    items: l.items.map((i) => ({ id: i.id, name: i.name, inTotal: i.inTotal, my: i.status ? { status: i.status, points: i.points } : undefined }) as unknown as ItemCard),
  } as unknown as LessonView));
  const v = { activity: { id: cd.activity.id, title: cd.activity.title, periodUnit: cd.activity.periodUnit }, lessons, total: 0 } as unknown as ActivityView;
  return <AdaHome v={v} guest={{ memberId: m.memberId, name: m.name, avatarUrl: m.avatarUrl, level: m.level, into: m.levelInto, need: m.levelNeed, rank: cards.data?.[m.memberId]?.rank ?? null, country: ctry.data?.country ?? null, pets: m.pets, decos: m.decos }} />;
}
