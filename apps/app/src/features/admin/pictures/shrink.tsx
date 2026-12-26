/** 舊照片重新壓縮：以前存的大張圖照現在的畫質壓小。先寫清楚幾張、大約省多少，打 ok 才開始；可以中途停。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, useApi } from "@kit/data";
import { Button, Card, confirmDanger, flashText, ProgressBar, Text } from "@kit/ui";
import type { ShrinkBoard } from "@shared/covers.ts";
import { sizeText } from "@shared/text.ts";

const PATH = "/admin/shrink";
/** 去年整批壓過一次的經驗：剩下原本的三成左右。 */
const KEEP = 0.3;
export default function Shrink() {
  const { data: b, reload } = useApi<ShrinkBoard>(PATH, { fresh: 0, poll: 15 });
  const [busy, setBusy] = useState(false);
  if (!b) return null;
  const go = async (on: boolean) => {
    if (on && !(await confirmDanger(`重新壓縮 ${b.left} 張舊照片`, `現在一共 ${sizeText(b.bytes)}，大約可以省 ${sizeText(b.bytes * (1 - KEEP))}。會用掉 ${b.left} 張這個月的縮圖張數。壓過的照片換不回原本的大小。`, "開始壓縮"))) return;
    setBusy(true);
    try {
      put(PATH, await api<ShrinkBoard>("POST", PATH, { on }));
      flashText(on ? "開始了，可以離開這一頁" : "停下來了，壓好的不會變", "good");
    } catch (e) {
      flashText(errorText(e), "bad");
      void reload();
    } finally {
      setBusy(false);
    }
  };
  const all = b.left + b.done;
  return (
    <Card gap={10}>
      <Text variant="headline">以前的照片</Text>
      <Text variant="callout" tone="muted">
        {b.left ? `還有 ${b.left} 張比較大的，一共 ${sizeText(b.bytes)}。${b.on ? "正在一張一張壓小。" : "可以照現在的設定重新壓小。"}` : "沒有太大的照片，不用再壓。"}
        {b.done ? `壓好 ${b.done} 張，省了 ${sizeText(b.saved) || "0 KB"}。` : ""}
      </Text>
      {b.on ? <ProgressBar value={all ? b.done / all : 0} label="壓好幾成" /> : null}
      {b.left ? (
        <View>
          <Button fullWidth variant={b.on ? "cancel" : "secondary"} label={b.on ? "先停下來" : "全部重新壓縮"} loading={busy} onPress={() => void go(!b.on)} />
        </View>
      ) : null}
    </Card>
  );
}
