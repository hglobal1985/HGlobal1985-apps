import { useEffect } from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useApi } from "@/state/session";
import { AppText, Button, EmptyState, LoadingView, Screen } from "@/ui";
import { HeaderSlotScreen } from "@/ui/header-slot";
import type { LineWaitView } from "@/api/client";

/**
 * LINE 傳來的大檔案還在存時的專屬連結 /f/L訊息編號（杜杜龍 2026-12-20 方案 A）：
 * 還沒存好＝顯示「正在存進雲頻道」並每 5 秒看一次；存好就直接換成這個檔案的頁面（不另外通知，同一件事不重複打擾）。
 */
export function LineWaitScreen({ messageId, onDone }: { messageId: string; /** 存好了：不換網址，由外面直接顯示檔案（會員編號網址用）。 */ onDone?: () => void }) {
  const { data, error, reload } = useApi<LineWaitView>(`/locker/line-wait/${encodeURIComponent(messageId)}`);
  const status = data?.status;
  useEffect(() => {
    if (status === "done" && data?.itemId) onDone ? onDone() : router.replace(`/f/${data.itemId}`);
  }, [status, data?.itemId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (status && status !== "saving") return;
    const id = setInterval(reload, 5000);
    return () => clearInterval(id);
  }, [status, reload]);
  const head = <HeaderSlotScreen title="LINE 傳來的檔案" backTo="/finder" />;
  if (status === "fail" || status === "dup" || status === "missing")
    return (
      <Screen>
        {head}
        <EmptyState icon={status === "dup" ? "information-circle-outline" : "alert-circle-outline"} title={status === "dup" ? "這個檔案之前存過了" : status === "missing" ? "找不到這個檔案" : "這個檔案沒有存成功"} body={data?.message || (status === "missing" ? "可能已經超過保留期限，請重新從 LINE 傳一次。" : "請重新從 LINE 傳一次。")} />
        <Button label="打開我的雲頻道" icon="folder-open-outline" onPress={() => router.replace("/finder")} fullWidth />
      </Screen>
    );
  return (
    <Screen>
      {head}
      <View style={{ alignItems: "center", gap: 12, paddingVertical: 24 }}>
        <LoadingView />
        <AppText variant="title" style={{ textAlign: "center" }}>正在存進雲頻道…</AppText>
        <AppText variant="body" tone="muted" style={{ textAlign: "center" }}>{error ? "暫時連不上，稍後會自動再試。" : "檔案比較大，大約 10 分鐘內存好；存好後這一頁會自動打開檔案，不用重新整理。"}</AppText>
      </View>
    </Screen>
  );
}
