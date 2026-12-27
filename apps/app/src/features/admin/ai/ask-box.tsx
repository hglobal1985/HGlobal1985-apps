/** 會員問 AI：用哪一個、一題最多讀幾個字，旁邊寫大約多少錢。按了馬上生效。 */
import { Card, Chips, Section, Text } from "@kit/ui";
import { ASK_BY, ASK_CHARS, askUsd, USD_TWD } from "@shared/ai-models.ts";
import type { Part } from "./part.ts";

const BY = ASK_BY.map((x) => ({ key: x.key, label: x.name }));
const CHARS = ASK_CHARS.map((n) => ({ key: String(n), label: `${n / 10_000} 萬字` }));
export function AskBox({ v, change, busy }: Part) {
  const { by, chars, rest } = v.ask;
  const cost = askUsd(by, chars) * USD_TWD;
  return (
    <Section title="會員問 AI" look="plain">
      <Card gap={10}>
        <Chips label="用哪一個" options={BY} value={by} onChange={(askBy) => (askBy === by || busy ? undefined : change({ askBy }))} />
        <Text variant="callout" tone="muted">
          {ASK_BY.find((x) => x.key === by)!.note}
        </Text>
        <Chips label="一題最多讀多少" options={CHARS} value={String(chars)} onChange={(n) => (Number(n) === chars || busy ? undefined : change({ askChars: Number(n) }))} />
        <Text variant="callout" tone="muted">
          {`一萬字大約是半小時多的分享。超過的，先挑和問題最像的給它讀。${by === "cloudflare" ? "" : "Claude 一次最多可以讀大約 70 萬字。"}`}
        </Text>
        <Text bold>{cost ? `讀滿的話，問一題大約 NT$${cost < 1 ? cost.toFixed(1) : Math.ceil(cost)}` : "從每天的免費額度扣"}</Text>
        {rest ? (
          <Text variant="callout" bold tone="danger">
            {`現在不能問：${rest}`}
          </Text>
        ) : null}
      </Card>
    </Section>
  );
}
