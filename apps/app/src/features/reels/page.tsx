/** 短影音頁：畫面在 host.tsx（網頁版接手伺服器先畫好的舞台）。 */
import { usePageTitle } from "@kit/ui/page-title";
import { still } from "@/shell/still.ts";
import { Host } from "./host";

export default still(function ReelsPage() {
  usePageTitle("");
  return <Host />;
});
