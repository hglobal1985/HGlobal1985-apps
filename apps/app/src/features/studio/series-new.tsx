/** 剛新增、還沒建立的系列（和還沒有課的系列）：選放在找課的哪一區。英文網址在「進階 › 網址」的前段取。 */
import { HEAD_LABEL } from "@shared/gate.ts";
import { readNewSeries } from "@shared/new-series.ts";
import { SegmentTabs } from "@kit/ui";
import { useDesk, useDoc } from "./desk.ts";
import { Group, Hint, useOptions } from "./parts.tsx";

const SAY = {
  courses: "會員在找課的「寰宇課程」看到這個系列。寰宇自己辦的放這裡，例如銅章會議、U40創業學院。",
  amway: "會員在找課的「安麗官方資源」看到這個系列。安麗公司給的放這裡，例如安麗表揚大會。",
} as const;
export function SeriesNew() {
  const desk = useDesk();
  const x = useDoc((d) => d.course);
  const empty = useOptions()?.series.find((s) => s.id === x.series)?.count === 0;
  if (x.head === "brands" || (!readNewSeries(x.series) && !empty)) return null;
  const now = x.head === "amway" ? "amway" : "courses";
  return (
    <Group title="這個系列放在找課的哪一區">
      <SegmentTabs options={(["courses", "amway"] as const).map((key) => ({ key, label: HEAD_LABEL[key] }))} value={now} onChange={(k) => (desk.whyCourse("series") ? undefined : desk.field("head", k))} />
      <Hint>{SAY[now]}</Hint>
    </Group>
  );
}
