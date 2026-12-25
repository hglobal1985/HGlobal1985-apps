/** 短影音頁：畫面在 host.tsx（網頁版接手伺服器先畫好的舞台）。 */
import { usePageTitle } from "@kit/ui/page-title";
import { Host } from "./host";

export default function ReelsPage() {
  usePageTitle("");
  return <Host />;
}
