/** 最常來的會員：這段時間來了幾天。 */
import { useState } from "react";
import { Avatar, Button, Card, ListRow, Section, Text } from "@kit/ui";
import { periodText, type StatsPage } from "@shared/stats.ts";

const FIRST = 5;
export function Regulars({ p }: { p: StatsPage }) {
  const [more, setMore] = useState(false);
  if (!p.regulars.length) return null;
  const list = more ? p.regulars : p.regulars.slice(0, FIRST);
  return (
    <Section title={p.days === 1 ? "今天來過的會員" : "最常來的會員"} look="plain">
      <Card gap={0}>
        {list.map((r, i) => (
          <ListRow
            key={r.id} dense line={i < list.length - 1} title={r.name} subtitle={r.sub} leading={<Avatar name={r.name} src={r.avatar} size={40} />} href={r.path}
            right={p.days === 1 ? undefined : <Text variant="callout" bold>{r.days} 天</Text>}
          />
        ))}
        {p.regulars.length > FIRST ? <Button variant="ghost" label={more ? "收起來" : `再看 ${p.regulars.length - FIRST} 位`} onPress={() => setMore(!more)} /> : null}
        {p.days === 1 ? null : (
          <Text variant="caption" tone="muted">
            {periodText(p.days)}裡，有打開網站的天數。
          </Text>
        )}
      </Card>
    </Section>
  );
}
