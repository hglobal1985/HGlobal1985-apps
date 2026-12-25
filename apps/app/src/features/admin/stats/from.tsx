/** 從哪裡打開網站、在哪個國家。 */
import { Card, Section, Text } from "@kit/ui";
import { numText, partText, SOURCES, type StatsPage } from "@shared/stats.ts";
import { Meters } from "../parts/meters.tsx";
import { countryText } from "./part.ts";

export function From({ p }: { p: StatsPage }) {
  const of = (list: readonly { key: string; n: number }[], name: (key: string) => string) => {
    const all = list.reduce((a, x) => a + x.n, 0);
    return list.map((x) => ({ key: x.key || "-", label: name(x.key), v: x.n, say: partText(x.n, all), sub: `${numText(x.n)} 次` }));
  };
  if (!p.sources.length) return null;
  return (
    <>
      <Section title="從哪裡打開" look="plain">
        <Card gap={0}>
          <Meters list={of(p.sources, (k) => SOURCES[k as keyof typeof SOURCES])} />
          <Text variant="caption" tone="muted">
            「直接打開」是自己打網址、從書籤，或瀏覽器沒說從哪裡來。
          </Text>
        </Card>
      </Section>
      {p.countries.length > 1 || (p.countries[0] && p.countries[0].key !== "TW") ? (
        <Section title="在哪個國家" look="plain">
          <Card gap={0}>
            <Meters list={of(p.countries, countryText)} />
          </Card>
        </Section>
      ) : null}
    </>
  );
}
