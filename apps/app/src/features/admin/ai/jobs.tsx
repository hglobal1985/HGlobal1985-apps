/** 每一項用到 AI 的工作：現在用哪個模型、今天做了幾次；按了換模型。 */
import { Card, choiceSheet, flashText, ListRow, Section, Text } from "@kit/ui";
import type { AiView } from "@shared/ai.ts";
import type { Part } from "./part.ts";

type Job = AiView["jobs"][number];
export function Jobs({ v, change }: Part) {
  const pick = async (j: Job) => {
    if (j.key === "ask" && v.ask.by !== "cloudflare") return flashText("問 AI 用哪一個，在上面「會員問 AI」那一塊改");
    if (j.choices.length < 2) return flashText("這一項只有這一種模型可以用");
    const byClaude = v.mode === "claude" && j.claude;
    const id = await choiceSheet({
      title: `「${j.label}」用哪個模型`,
      message: byClaude ? "現在交給 Claude 做；這裡選的是換成 Cloudflare 時要用的。" : undefined,
      options: j.choices.map((m) => ({ key: m.id, label: m.name, sub: m.note, selected: m.id === j.model })),
    });
    if (id && id !== j.model) change({ models: { [j.key]: id } });
  };
  return (
    <Section title="每一項工作用哪個模型" look="plain">
      <Card gap={0}>
        {v.jobs.map((j, i) => (
          <ListRow
            key={j.key}
            line={i < v.jobs.length - 1}
            title={j.label}
            subtitle={j.desc}
            note={`${j.now}${j.claude ? "" : "・只能用 Cloudflare"}`}
            right={
              j.today.n ? (
                <Text variant="caption" bold tone="muted" style={{ textAlign: "right" }}>
                  {`今天 ${j.today.n} 次${j.today.neurons ? `\n${j.today.neurons.toLocaleString("en-US")} 點` : ""}`}
                </Text>
              ) : undefined
            }
            onPress={() => void pick(j)}
          />
        ))}
      </Card>
    </Section>
  );
}
