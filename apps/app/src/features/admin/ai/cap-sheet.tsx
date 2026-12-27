/** 改上限：一邊改、一邊看最多可能多花多少；會多花錢的，按鈕上就寫金額。 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { EditSheet, Stepper, Text, undoBar, type UndoInfo } from "@kit/ui";
import { AI_DAILY_MAX, extraUsd, moneyText } from "@shared/ai-models.ts";
import type { AiView } from "@shared/ai.ts";
import { AI_AT } from "./part.ts";

export default function CapSheet({ v, onClose }: { v: AiView; onClose: () => void }) {
  const { c, sp } = useTheme();
  const [daily, setDaily] = useState(v.daily.cap);
  const [month, setMonth] = useState(v.month.capUsd);
  const day = extraUsd(daily);
  const raise = day > extraUsd(v.daily.cap) || month > v.month.capUsd;
  const save = async () => {
    const { undo } = await api<{ undo: UndoInfo }>("PUT", AI_AT, { ver: v.ver, change: { daily, monthUsd: month }, agree: { day, month } });
    void refresh(AI_AT);
    undoBar(undo, () => refresh(AI_AT));
  };
  return (
    <EditSheet title="每天的上限" subtitle={`免費的是每天 ${v.daily.free.toLocaleString("en-US")} 點，整個網站一起用`} dirty={daily !== v.daily.cap || month !== v.month.capUsd} saveLabel={raise ? "同意並儲存" : "儲存"} onSave={save} onClose={onClose}>
      <Stepper label="每天最多用到" value={daily} min={0} max={AI_DAILY_MAX} step={1000} say={(n) => `${n.toLocaleString("en-US")} 點`} onChange={setDaily} hint="聲音轉文字一分鐘大約 47 點；按中間的數字可以直接打。" />
      <Stepper label="一個月最多多花（美元）" value={month} min={0} max={50} say={(n) => `US$${n}`} onChange={setMonth} hint="每天的加起來到這個數字，這個月就只用免費的。" />
      <View style={{ backgroundColor: day ? c.warningSoft : c.accentSoft, borderRadius: 14, padding: sp(14), gap: 4 }}>
        <Text bold>{day && v.month.off ? "現在不會多花錢" : day ? `一天最多可能多花 ${moneyText(day)}` : daily ? "只用免費的，不會多花錢" : "設成 0，全部的 AI 都會先停下來"}</Text>
        {day ? (
          <Text variant="callout">
            {v.month.off ? `${v.month.off}；打開以後才會用到這裡的上限。` : month ? `一個月最多 ${moneyText(month)}。實際用多少才算多少。` : "但是一個月最多多花設成 0，所以免費的用完還是會停，不會多花錢。"}
          </Text>
        ) : null}
      </View>
    </EditSheet>
  );
}
