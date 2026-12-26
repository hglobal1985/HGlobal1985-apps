/** 把一門課已經開通的學員，加進同系列的其他課：選從哪一門、加到哪幾門 → 先看各加幾位 → 加入。 */
import { useState } from "react";
import { api, errorText, refresh } from "@kit/data";
import { BottomSheet, Button, Check, flashText, FormBlock, Select, Text, undoBar, useSheetDismiss } from "@kit/ui";
import type { RosterPlan, SeriesEdit } from "@shared/studio-api.ts";

type Props = { data: SeriesEdit; path: string; onClose: () => void };
export default function RosterSheet(p: Props) {
  return (
    <BottomSheet tall title="把報名名單帶到其他課" subtitle="直接開通，不用再審核；他們不會收到通知" closeLabel={false} onClose={p.onClose}>
      <Body {...p} />
    </BottomSheet>
  );
}
function Body({ data, path }: Props) {
  const close = useSheetDismiss();
  const from = data.courses.filter((x) => x.enrolled);
  const [src, setSrc] = useState(from[0]!.id);
  const [to, setTo] = useState<string[]>([]);
  const [plan, setPlan] = useState<RosterPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const pick = (ids: string[]) => {
    setTo(ids);
    setPlan(null);
  };
  const total = plan?.to.reduce((n, x) => n + x.add, 0) ?? 0;
  const run = async (dry: boolean) => {
    setBusy(true);
    try {
      const r = await api<RosterPlan>("POST", `${path}/roster`, { from: src, to, dry });
      if (dry) setPlan(r);
      else {
        const fresh = () => refresh(path, "/courses", "/orders");
        void fresh();
        return close(() => (r.undo ? undoBar(r.undo, fresh) : flashText("他們本來就都在裡面了")));
      }
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  const others = data.courses.filter((x) => x.id !== src && x.status !== "archived");
  return (
    <>
      <Select
        label="從哪一門課"
        value={src}
        options={from.map((x) => ({ key: x.id, label: `${x.title}（${x.enrolled} 人）` }))}
        onChange={(id) => {
          setSrc(id);
          pick(to.filter((x) => x !== id));
        }}
      />
      <FormBlock title="加到哪幾門">
        {others.map((x) => {
          const n = plan?.to.find((t) => t.id === x.id);
          return <Check key={x.id} label={x.title} sub={n ? n.skip || `會加 ${n.add} 位${n.had ? `，${n.had} 位本來就在` : ""}` : undefined} value={to.includes(x.id)} onChange={(on) => pick(on ? [...to, x.id] : to.filter((k) => k !== x.id))} />;
        })}
        {others.length ? null : <Text tone="muted">這個系列沒有別的課。</Text>}
      </FormBlock>
      <Button fullWidth loading={busy} disabled={!to.length || (!!plan && !total)} label={!plan ? "先看會加幾位" : total ? `加入 ${total} 筆` : "沒有要加的人"} onPress={() => void run(!plan)} />
    </>
  );
}
