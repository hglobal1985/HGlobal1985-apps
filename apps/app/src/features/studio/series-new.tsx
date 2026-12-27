/** 剛新增、還沒建立的系列（和還沒有課的系列）：選放在找課的哪一區；新的可以順便取英文網址。 */
import { HEAD_LABEL } from "@shared/gate.ts";
import { newSeries, readNewSeries } from "@shared/new-series.ts";
import { Field, SegmentTabs } from "@kit/ui";
import { useDesk, useDoc } from "./desk.ts";
import { Group, useOptions } from "./parts.tsx";
import { useUrls } from "./url-live.tsx";

export function SeriesNew() {
  const x = useDoc((d) => d.course);
  const empty = useOptions()?.series.find((s) => s.id === x.series)?.count === 0;
  const born = readNewSeries(x.series);
  if (x.head === "brands" || (!born && !empty)) return null;
  return (
    <>
      <Group title="這個系列放在哪一區">
        <Zone />
      </Group>
      {born ? <Slug name={born.name} slug={born.slug} /> : null}
    </>
  );
}
function Zone() {
  const desk = useDesk();
  const head = useDoc((d) => d.course.head);
  const options = (["courses", "amway"] as const).map((key) => ({ key, label: HEAD_LABEL[key] }));
  return <SegmentTabs options={options} value={head === "amway" ? "amway" : "courses"} onChange={(k) => (desk.whyCourse("series") ? undefined : desk.field("head", k))} />;
}
function Slug({ name, slug }: { name: string; slug: string }) {
  const desk = useDesk();
  const why = useUrls()?.slugWhy;
  return <Field label="系列的英文網址（可以不填）" value={slug} onChange={(v) => desk.field("series", newSeries(name, v))} max={30} paste={false} error={slug ? why : undefined} placeholder="例如：gold" hint="有填的話，這個系列的卡網址都會是這個開頭" />;
}
