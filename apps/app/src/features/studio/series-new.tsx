/** 剛新增、還沒建立的系列（和還沒有課的系列）：問是誰辦的（決定放在找課的哪一區）。英文網址在「進階 › 網址」的前段取。 */
import { readNewSeries } from "@shared/new-series.ts";
import { HEAD_ASK } from "@shared/where.ts";
import { useDesk, useDoc } from "./desk.ts";
import { Group, useOptions } from "./parts.tsx";
import { WhoMade } from "./who-made.tsx";

export function SeriesNew() {
  const desk = useDesk();
  const x = useDoc((d) => d.course);
  const empty = useOptions()?.series.find((s) => s.id === x.series)?.count === 0;
  if (x.head === "brands" || (!readNewSeries(x.series) && !empty)) return null;
  return (
    <Group title={HEAD_ASK}>
      <WhoMade value={x.head} list={["courses", "amway"]} disabled={!!desk.whyCourse("series")} onChange={(k) => desk.field("head", k)} />
    </Group>
  );
}
