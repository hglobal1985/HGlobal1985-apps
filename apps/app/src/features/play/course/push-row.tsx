/** 「報名審核中」最上面那一列：這支手機還收不到通知時才出現，按了就開，審核好了馬上知道。 */
import { flashText, SheetRow } from "@kit/ui";
import { usePush } from "@/features/notices/use-push.ts";

export default function PushRow() {
  const { state, turn } = usePush();
  if (state !== "off") return null;
  return <SheetRow icon="notifications-outline" title="按此開啟手機通知" subtitle="審核結果第一時間通知你" chevron onPress={() => void turn(true).then((ok) => ok && flashText("已經打開，審核好會馬上通知你"))} />;
}
