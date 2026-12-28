/** 單獨給某一位：每天多幾次，或不限。 */
import { useState } from "react";
import { Avatar, Button, Card, EmptyState, lazyPart, ListRow, Section, Text } from "@kit/ui";
import { type AiExtra, type AiUse, type AiUseRules, type AiUsesView, AI_USES, NO_LIMIT } from "@shared/ai.ts";
import { SHORT } from "./part.ts";

const ExtraSheet = lazyPart(() => import("./extra-sheet"));
export function Extras({ view, rules, keys }: { view: AiUsesView; rules: AiUseRules; keys: readonly AiUse[] }) {
  const [open, setOpen] = useState<AiExtra | "new" | null>(null);
  const list = view.extras.filter((x) => keys.includes(x.use));
  return (
    <Section title="單獨給某一位" count={list.length} look="plain" right={<Button size="small" variant="secondary" icon="add" label="給某一位" onPress={() => setOpen("new")} />}>
      <Card gap={0}>
        {list.length ? (
          list.map((x) => (
            <ListRow
              key={`${x.member}:${x.use}`}
              title={x.name}
              subtitle={[x.rank, x.center].filter(Boolean).join("・")}
              note={x.note || undefined}
              leading={<Avatar name={x.name} src={x.avatar} />}
              right={
                <Text variant="callout" bold style={{ textAlign: "right" }}>
                  {`${SHORT[x.use]}\n${x.n === NO_LIMIT ? "不限" : `每天多 ${x.n} ${AI_USES[x.use].unit}`}`}
                </Text>
              }
              onPress={() => setOpen(x)}
            />
          ))
        ) : (
          <EmptyState icon="ph-user-plus" title="還沒有單獨給誰" body="想讓某一位多用幾次，或不限次數，按「給某一位」。" />
        )}
      </Card>
      {open ? <ExtraSheet view={view} rules={rules} keys={keys} was={open === "new" ? null : open} onClose={() => setOpen(null)} /> : null}
    </Section>
  );
}
