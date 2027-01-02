/** 每一款 App 好不好、現在是哪一版。 */
import { Card, ListRow, Section, Text } from "@kit/ui";
import type { AppState } from "@shared/ops.ts";
import { agoText } from "@shared/time.ts";
import { Lamp, lampSay } from "../parts/lamp.tsx";

export function Apps({ list }: { list: AppState[] }) {
  return (
    <Section title="每一款 App" look="plain">
      <Card gap={0}>
        {list.map((a, i) => (
          <ListRow
            key={a.app}
            dense
            href={a.path}
            line={i < list.length - 1}
            leading={<Lamp state={a.state} />}
            title={a.name}
            subtitle={a.state === "ok" ? `${a.ms < 100 ? "馬上" : `${(a.ms / 1000).toFixed(1)} 秒`}回答・${agoText(a.at)}問的${a.ver ? `・版本 ${a.ver}` : ""}` : a.text}
            right={
              <Text variant="callout" bold tone={a.state === "bad" ? "danger" : a.state === "ok" ? "success" : "muted"}>
                {lampSay(a.state)}
              </Text>
            }
          />
        ))}
      </Card>
    </Section>
  );
}
