import { useLocalSearchParams } from "expo-router";
import { LockerCodeScreen } from "@/features/locker/locker-code-page";
import { EmptyState, Screen } from "@/ui";

/** /國碼＋會員編號/LINE/資料夾…：Line儲存櫃裡的資料夾網址（杜杜龍 2026-12-12）。其他三段以上的網址沒有對應的頁面。 */
export default function LockerCodeFolderRoute() {
  const { slug, name, rest } = useLocalSearchParams<{ slug: string; name: string; rest: string[] | string }>();
  if ((name ?? "").toLowerCase() === "line" && /^[A-Za-z]{2}\d{3,15}(-\d)?$/.test(slug ?? "")) return <LockerCodeScreen code={slug!} path={(Array.isArray(rest) ? rest : [rest ?? ""]).filter(Boolean).join("/")} />;
  return (
    <Screen header={false}>
      <EmptyState icon="link-outline" title="找不到這個網址" />
    </Screen>
  );
}
