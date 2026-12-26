/** 綁定官方 LINE：①加好友 ②取連結。綁好以後，用 LINE 傳的東西會自動存進來；做完這一頁會自己換成雲端檔案。 */
import { useState } from "react";
import { View } from "react-native";
import { openOutside } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, ProgressBar, Text } from "@kit/ui";
import type { LineMine } from "@shared/line.ts";
import { AddFriend } from "./oa-bar.tsx";

/** 在官方帳號的聊天室裡先打好「綁定」兩個字，只要按送出。 */
const askLink = (add: string): string => `https://line.me/R/oaMessage/${encodeURIComponent(decodeURIComponent(new URL(add).pathname.split("/").filter(Boolean).at(-1) ?? ""))}/?${encodeURIComponent("綁定")}`;

export function BindSteps({ line }: { line: LineMine }) {
  const { sp } = useTheme();
  const [step, setStep] = useState(line.friend ? 2 : 1);
  if (!line.add)
    return (
      <Card>
        <Text>官方 LINE 還在準備中，請過幾分鐘再打開這一頁。</Text>
      </Card>
    );
  return (
    <Card gap={12}>
      <Text variant="title" bold>
        綁定 LINE
      </Text>
      <Text>綁好以後，把照片、影片、檔案、連結傳給官方 LINE，就會自動存進你的雲端檔案。</Text>
      <View style={{ gap: sp(6) }}>
        <Text tone="muted">{`只要一次・第 ${step}／2 步`}</Text>
        <ProgressBar value={step / 2} label={`第 ${step} 步，一共 2 步`} />
      </View>
      {step === 1 ? (
        <>
          <Text variant="headline" bold>
            1. 加官方帳號好友
          </Text>
          <AddFriend url={line.add} tone="register" />
          <Button fullWidth variant="secondary" label="下一步（已經是好友）" onPress={() => setStep(2)} />
        </>
      ) : (
        <>
          <Text variant="headline" bold>
            2. 取得綁定連結
          </Text>
          <Text>按「取連結」，在 LINE 按送出，再點官方帳號回你的連結，就綁好了。</Text>
          <Button fullWidth icon="chatbubble-ellipses" label="取連結" onPress={() => openOutside(askLink(line.add!))} />
          <Button fullWidth variant="ghost" label="上一步" onPress={() => setStep(1)} />
        </>
      )}
    </Card>
  );
}
