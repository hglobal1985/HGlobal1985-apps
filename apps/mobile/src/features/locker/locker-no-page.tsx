import { useLocalSearchParams } from "expo-router";
import { useApi } from "@/state/session";
import { ErrorView, LoadingView, Screen } from "@/ui";
import { LineWaitScreen } from "./line-wait";
import { LockerItemScreen } from "./locker-item-page";

/**
 * Line儲存櫃單一檔案的會員編號網址（/TW9475831/2026a001；杜杜龍 2026-12-12）：先找出是哪個檔案，再照 /f/編號 的單一檔案頁顯示。
 * 網址列維持會員編號網址；能不能看仍由 /locker/item 判斷。
 */
export function LockerNoScreen({ code, no }: { code: string; no: string }) {
  const { t } = useLocalSearchParams<{ t?: string }>(); // 單一檔案分享連結的分享碼（杜杜龍 2026-12-16）
  const { data, error, reload } = useApi<{ id: string; wait?: string }>(`/locker/by-no?code=${encodeURIComponent(code)}&no=${encodeURIComponent(no.toLowerCase())}`);
  if (error && !data) return <Screen header={false}><ErrorView message={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen header={false}><LoadingView /></Screen>;
  if (data.wait) return <LineWaitScreen messageId={data.wait} onDone={reload} />;
  return <LockerItemScreen id={data.id} shareToken={typeof t === "string" ? t : undefined} />;
}
