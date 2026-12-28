/** AI 使用次數：重點卡、轉逐字稿。問 AI 的次數在「問 AI › 次數」（杜杜龍 2026-12-28 集中到同一個地方）。 */
import { Card, ListRow } from "@kit/ui";
import { UsesPage } from "./uses-page.tsx";

export default function AiUses() {
  return (
    <UsesPage code="ai.uses" keys={["cards", "transcribe"]}>
      <Card gap={0}>
        <ListRow icon="ph-sparkle" title="問 AI 的次數" subtitle="問 AI 講師、問這堂課一天可以問幾次" href="/admin/ask/counts" />
      </Card>
    </UsesPage>
  );
}
