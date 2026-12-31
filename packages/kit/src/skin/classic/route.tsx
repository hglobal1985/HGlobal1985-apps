/** 課程路線：一堂一列，環形進度，現在這一堂是淡綠底。超過 30 堂只畫看得到的。 */
import type { ReactNode } from "react";
import { useTheme } from "../../theme/theme.tsx";
import { Card } from "../../ui/card.tsx";
import { MaterialRow } from "../../ui/course-card.tsx";
import { List } from "../../ui/list";
import type { RouteProps } from "../types.ts";

export default function Route(p: RouteProps) {
  return <RouteView {...p} />;
}
/** top＝別款佈景放在第一堂上面的裝飾。 */
export function RouteView({ steps, top }: RouteProps & { top?: ReactNode }) {
  const { sz, sp } = useTheme();
  return (
    <Card gap={0} style={{ padding: sp(6), overflow: top ? "hidden" : undefined }}>
      {top}
      <List items={steps} keyOf={(s) => s.key} rowHeight={sz(68)} render={(s) => <MaterialRow title={s.title} who={s.who} faces={s.faces} files={s.files} sub={s.sub} progress={s.progress} done={s.done} now={s.now} going={s.going} play={s.play} locked={s.locked} kind={s.kind} icon={s.icon} onPress={s.onPress} href={s.href} action={s.action} no={s.no} />} />
    </Card>
  );
}
