import { useLocalSearchParams } from "expo-router";
import { View } from "react-native";
import { FM_NAME } from "@/api/client";
import { FilesScreen } from "@/features/files/files-screen";
import { PageHeader } from "@/features/page-header";
import { useApi } from "@/state/session";
import { ErrorView, LoadingView } from "@/ui";

/**
 * /tag/…：檔案下載的標籤網址（杜杜龍 2026-12-21）。
 * /tag/編號＝永久網址（依序自動編號、永遠不變）；/tag/短網址（例 /tag/opp）；/tag/短網址/編號 以編號為準。
 * 找出是哪個品牌／分類後，畫面就是那個標籤的檔案頁（和 /files?brand=… 同一頁）。
 */
export default function TagRoute() {
  const { path } = useLocalSearchParams<{ path: string | string[] }>();
  const parts = (Array.isArray(path) ? path : [path ?? ""]).filter(Boolean).slice(0, 2).map((x) => encodeURIComponent(String(x)));
  const r = useApi<{ id: string }>(parts.length ? `/files/tag/${parts.join("/")}` : null);
  if (r.data?.id) return <FilesScreen brand={r.data.id} />;
  return (
    <View style={{ flex: 1 }}>
      <PageHeader title={FM_NAME} path="/files" backTo="/files" />
      {r.error || !parts.length ? <ErrorView message={r.error ?? "找不到這個標籤"} onRetry={r.reload} /> : <LoadingView />}
    </View>
  );
}
