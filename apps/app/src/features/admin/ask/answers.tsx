/** 問 AI › 回答方式：AI 讀哪些課、答案重複使用、用哪一個 AI。按了馬上生效。 */
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Chips, flashText, FormBlock, Icon, Press, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import { ASK_BY, ASK_CHARS, askUsd, USD_TWD } from "@shared/ai-models.ts";
import type { AiView } from "@shared/ai.ts";
import { Cols } from "../setting/cols.tsx";
import { AI_AT, type AiChange } from "../ai/part.ts";
import { AskScreen } from "./part.tsx";

export default function AskAnswers() {
  return (
    <AskScreen title="回答方式">
      {(v, change, busy) => (
        <Cols
          left={
            <>
              <FormBlock title="AI 讀哪些課" hint="提問的人沒有瀏覽權限的課，要不要拿來回答">
                <Pick on={v.all} title="包含在回答裡" sub="講師全部的分享都讀，大家拿到同一份答案，比較省額度。出處會寫他為什麼還不能看。" onPress={() => void (v.all || busy || change({ all: true }))} />
                <Pick on={!v.all} title="排除，不用" sub="只讀提問的人自己看得到的課；答案依權限分開存，比較花額度。" onPress={() => void (!v.all || busy || change({ all: false }))} />
              </FormBlock>
              <FormBlock title="答案重複使用">
                <SwitchRow label="相同問題用存好的答案" sub="第一個人問過以後，後面的人直接拿到，不再花額度" value={v.reuse} disabled={busy} onChange={(reuse) => void change({ reuse })} />
                <SwitchRow label="「問這堂課」也一樣" value={v.reuse && v.reuseCourse} disabled={busy} why={v.reuse ? undefined : "先打開上面那一項"} onChange={(reuseCourse) => void change({ reuseCourse })} />
                <SwitchRow label="逐字稿改錯字後，重新回答" sub="打開比較花額度" value={v.reuse && v.typo} disabled={busy} why={v.reuse ? undefined : "先打開最上面那一項"} onChange={(typo) => void change({ typo })} />
                <Text variant="callout" tone="muted">
                  講師新增或下架課程時，一定會重新回答；問答庫裡「固定」的除外。
                </Text>
              </FormBlock>
            </>
          }
          right={<Engine />}
        />
      )}
    </AskScreen>
  );
}
function Pick({ on, title, sub, onPress }: { on: boolean; title: string; sub: string; onPress: () => void }) {
  const { c, sp } = useTheme();
  return (
    <Press label={`${title}${on ? "，現在選這個" : ""}`} aria-pressed={on} squeeze="row" onPress={onPress} style={{ flexDirection: "row", gap: sp(10), padding: sp(12), borderRadius: 14, borderWidth: on ? 2 : 1, margin: on ? 0 : 1, borderColor: on ? c.accent : c.border }}>
      <Icon name={on ? "radio-button-on" : "radio-button-off"} size={24} color={on ? c.accent : c.textMuted} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text bold>{title}</Text>
        <Text variant="callout" tone="muted">
          {sub}
        </Text>
      </View>
    </Press>
  );
}
/** AI 中心存的那幾項：改一項馬上生效。 */
export function useAi() {
  const { data } = useApi<AiView>(AI_AT, { fresh: 0 });
  const change = async (x: AiChange): Promise<boolean> => {
    try {
      const { undo } = await api<{ undo: UndoInfo }>("PUT", AI_AT, { ver: data?.ver, change: x });
      await refresh(AI_AT);
      undoBar(undo, () => refresh(AI_AT));
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      void refresh(AI_AT);
      return false;
    }
  };
  return { ask: data?.ask, change };
}
const BY = ASK_BY.map((x) => ({ key: x.key, label: x.name }));
const CHARS = ASK_CHARS.map((n) => ({ key: String(n), label: `${n / 10_000} 萬字` }));
function Engine() {
  const { ask, change } = useAi();
  if (!ask) return null;
  const { by, chars, rest } = ask;
  const cost = askUsd(by, chars) * USD_TWD;
  return (
    <FormBlock title="用哪一個 AI">
      <Chips options={BY} value={by} onChange={(askBy) => void (askBy === by || change({ askBy }))} />
      <Text variant="callout" tone="muted">
        {ASK_BY.find((x) => x.key === by)!.note}
      </Text>
      <Chips label="一題最多讀多少" options={CHARS} value={String(chars)} onChange={(n) => void (Number(n) === chars || change({ askChars: Number(n) }))} />
      <Text variant="callout" tone="muted">
        {`一萬字大約是半小時多的分享。超過的，先挑和問題最像的給它讀。${by === "cloudflare" ? "" : "Claude 一次最多可以讀大約 70 萬字。"}`}
      </Text>
      <Text bold>{cost ? `讀滿的話，問一題大約 NT$${cost < 1 ? cost.toFixed(1) : Math.ceil(cost)}` : "從每天的免費額度扣"}</Text>
      {rest ? (
        <Text variant="callout" bold tone="danger">
          {`現在不能問：${rest}`}
        </Text>
      ) : null}
    </FormBlock>
  );
}
