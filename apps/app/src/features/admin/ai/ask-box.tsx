/** 會員問 AI：用哪一個、一題最多讀幾個字，旁邊寫大約多少錢。按了馬上生效。 */
import { useState } from "react";
import { Button, Card, Chips, EditSheet, Field, Section, Text } from "@kit/ui";
import { ASK_BY, ASK_CHARS, ASK_NOTICE_MAX, askUsd, USD_TWD } from "@shared/ai-models.ts";
import type { AiChange, Part } from "./part.ts";

const BY = ASK_BY.map((x) => ({ key: x.key, label: x.name }));
const CHARS = ASK_CHARS.map((n) => ({ key: String(n), label: `${n / 10_000} 萬字` }));
export function AskBox({ v, change, busy, save }: Part & { save: (x: AiChange) => Promise<boolean> }) {
  const { by, chars, rest, notice } = v.ask;
  const [draft, setDraft] = useState<string | null>(null);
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
      <Card gap={10}>
        <Text bold>AI 聊天室公告</Text>
        <Text variant="callout" tone={notice ? undefined : "muted"}>
          {notice || "現在沒有公告。寫了以後，會固定在每一個「問 AI」聊天室的最上面。"}
        </Text>
        <Button variant="secondary" label={notice ? "修改公告" : "寫公告"} onPress={() => setDraft(notice)} />
      </Card>
      {draft !== null ? (
        <EditSheet title="AI 聊天室公告" subtitle="清空再按發布，就是拿掉公告" dirty={draft.trim() !== notice} onSave={() => save({ askNotice: draft })} onClose={() => setDraft(null)}>
          <Field label="公告文字" multiline rows={5} max={ASK_NOTICE_MAX} value={draft} onChange={setDraft} />
        </EditSheet>
      ) : null}
    </Section>
  );
}
