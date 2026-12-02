import { useLocalSearchParams } from "expo-router";
import type { ActivityView, GardenView, ItemCard, LessonView } from "@homework/contract";
import { AdaHome } from "@/farm/ada-home";
import { useApplyTheme } from "@/farm/themes";
import { useData } from "@/state/session";
import { Empty, Loading, Note, Screen } from "@/kit";

const STATUS = { g: "graded", d: "draft", r: "returned", s: "submitted" } as const;

/**
 * 某位同學的個人花園（杜杜龍 2026-12-02：後花園點一座花園，再按「進入花園」進來）：唯讀的中央花園——
 * 用後花園資料（每個作業項目一個狀態字母）畫出他的花圃，沒有開始作業鈕、不顯示分數、不能進交誼廳。右上角 ✕ 回上一頁。
 */
export default function MemberGarden() {
  const { id, member } = useLocalSearchParams<{ id: string; member: string }>();
  useApplyTheme("ada");
  const g = useData<GardenView>(`/activities/${id}/garden`);
  const act = useData<ActivityView>(`/activities/${id}`);
  // 獎銜來自整批預載的 cards（與後花園資訊卡同一份資料，顯示一致）
  const ctry = useData<{ country: string | null }>(`/activities/${id}/garden/${member}/country`);
  const cards = useData<Record<string, { rank: string | null; center: string | null }>>(`/activities/${id}/garden/cards`);
  if (!g.data || !act.data) return <Screen title="花園">{g.error || act.error ? <Note tone="bad">{g.error ?? act.error}</Note> : <Loading />}</Screen>;
  const m = g.data.members.find((x) => x.memberId === member);
  if (!m) return <Screen title="花園"><Empty title="找不到這位同學的花園" /></Screen>;
  let k = 0;
  const lessons: LessonView[] = act.data.lessons.map((l, li) => {
    const count = g.data!.lessons[li]?.items ?? l.items.length;
    const items = Array.from({ length: count }, (_, n): ItemCard & { my?: { status: string } } => {
      const code = m.crops[k++] ?? "n";
      return { ...(l.items[n] ?? ({ id: `${l.id}-${n}`, name: "", inTotal: true } as unknown as ItemCard)), my: code in STATUS ? ({ status: STATUS[code as keyof typeof STATUS], points: null } as never) : undefined };
    });
    return { ...l, items: items as never };
  });
  const v = { ...act.data, lessons, total: 0 } as ActivityView;
  return <AdaHome v={v} guest={{ memberId: m.memberId, name: m.name, avatarUrl: m.avatarUrl, level: m.level, into: m.levelInto, need: m.levelNeed, rank: cards.data?.[m.memberId]?.rank ?? null, country: ctry.data?.country ?? null, pets: m.pets, decos: m.decos }} />;
}
