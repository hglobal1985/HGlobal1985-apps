/**
 * 名片下方那一排職務膠囊要顯示哪些文字（純計算，「我」頁與首頁共用，見 self-info-card.tsx 的 SelfPills）。
 * - 有職務（超級管理員、總部秘書、會長、音控、課務、審核員、審核群組…）：每個職務一顆膠囊。
 * - 「寰宇創辦人」不顯示膠囊（杜杜龍 2026-12-15）。
 * - 沒有任何職務：管理員顯示「管理員」；一般學員什麼都不顯示（杜杜龍 2026-12-18：移除「學員」膠囊，所有學員都不需要）。
 */
export function selfPillLabels(member: { role?: string | null; titles?: readonly string[] | null }, founderTitle: string): string[] {
  const titles = member.titles ?? [];
  const shown = titles.filter((t) => t !== founderTitle);
  if (shown.length) return shown;
  if (titles.includes(founderTitle)) return [];
  return member.role === "admin" ? ["管理員"] : [];
}
