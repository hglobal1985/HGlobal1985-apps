/** 正在傳第幾個、到哪裡了。沒有在傳就不佔位子。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { ProgressBar, Text } from "@kit/ui";
import { useSending } from "./send.ts";

export function SendingBar({ to }: { to: string }) {
  const { sp } = useTheme();
  const s = useSending(to);
  if (!s) return null;
  const what = s.clip && s.part < 0.8 ? "正在把短片壓小" : "上傳中";
  return (
    <View aria-live="polite" style={{ gap: sp(6) }}>
      <Text bold>{`${what}　${s.at}/${s.all}`}</Text>
      <ProgressBar value={(s.at - 1 + s.part) / s.all} label={what} />
      <Text variant="caption" tone="muted">{s.clip ? "壓短片要的時間和影片一樣長，請讓畫面開著。" : "可以先去別頁，會繼續傳。"}</Text>
    </View>
  );
}
