/** 問 AI › 聊天室：公告、附加功能；提示文字在下一頁。 */
import { useState } from "react";
import { Button, Card, EditSheet, Field, FormBlock, ListRow, SwitchRow, Text } from "@kit/ui";
import { ASK_NOTICE_MAX } from "@shared/ai-models.ts";
import type { AskRules } from "@shared/ask-rules.ts";
import { Cols } from "../setting/cols.tsx";
import { useAi } from "./answers.tsx";
import { AskScreen } from "./part.tsx";

type Key = "hot" | "addon" | "course" | "listen" | "keep" | "vote" | "quoteLocked";
const TOOLS: { key: Key; label: string; sub?: string }[] = [
  { key: "hot", label: "熱門問題", sub: "最多人問的三題放最上面" },
  { key: "addon", label: "講師本人補充", sub: "本人可以在 AI 的回答下面補一句" },
  { key: "course", label: "推薦看完整課程", sub: "回答下面放出處那一堂的連結" },
  { key: "listen", label: "聽回答", sub: "用手機自己的聲音唸出來，不花錢" },
  { key: "keep", label: "分享與收藏", sub: "收藏的放在「我的收藏」的「AI 問問題」" },
  { key: "vote", label: "這個回答有幫助嗎", sub: "說沒有的，會列在「問 AI」首頁等你看" },
  { key: "quoteLocked", label: "不能看的課，出處也顯示原話", sub: "關著的話只寫是哪一堂、為什麼還不能看" },
];
export default function AskRoomSetting() {
  return (
    <AskScreen title="聊天室">
      {(v, change, busy) => (
        <Cols
          left={
            <>
              <Notice />
              <Card gap={0}>
                <ListRow icon="chatbubble-ellipses-outline" title="提示文字" subtitle="扣次數、免扣次數、用完…要怎麼說" href="/admin/ask/says" />
              </Card>
            </>
          }
          right={
            <FormBlock title="附加功能" hint="按了馬上生效">
              {TOOLS.map((x) => (
                <SwitchRow key={x.key} label={x.label} sub={x.sub} value={v[x.key]} disabled={busy} onChange={(on) => void change({ [x.key]: on } as Partial<AskRules>)} />
              ))}
            </FormBlock>
          }
        />
      )}
    </AskScreen>
  );
}
function Notice() {
  const { ask, change } = useAi();
  const [draft, setDraft] = useState<string | null>(null);
  if (!ask) return null;
  const { notice } = ask;
  return (
    <FormBlock title="聊天室公告" hint="固定在每一個「問 AI」聊天室的最上面">
      <Text variant="callout" tone={notice ? undefined : "muted"}>
        {notice || "現在沒有公告。"}
      </Text>
      <Button variant="secondary" label={notice ? "修改公告" : "寫公告"} onPress={() => setDraft(notice)} />
      {draft !== null ? (
        <EditSheet title="聊天室公告" subtitle="清空再按發布，就是拿掉公告" dirty={draft.trim() !== notice} onSave={() => change({ askNotice: draft })} onClose={() => setDraft(null)}>
          <Field label="公告文字" multiline rows={5} max={ASK_NOTICE_MAX} value={draft} onChange={setDraft} />
        </EditSheet>
      ) : null}
    </FormBlock>
  );
}
