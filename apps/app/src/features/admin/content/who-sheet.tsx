/** 「誰能看」：課程自己的範圍和獎銜；四種身分另外指定給看、不給看（課程、影片、相簿都可以）。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { EditSheet, FormBlock, LoadingRow, SegmentTabs, Select, SwitchRow, Text } from "@kit/ui";
import { VIEW_SCOPE_LABEL, VIEW_SCOPES, type ViewScope } from "@shared/gate.ts";
import type { LibDo, LibShow } from "@shared/library.ts";
import { WATCH_LABEL, WATCH_KINDS, type WatchKind } from "@shared/member.ts";
import { sayLook, type SheetProps, useLook, useOptions } from "./look.ts";

const SAME = "same";
const SHOWS: { key: LibShow | typeof SAME; label: string }[] = [
  { key: SAME, label: "不改" },
  { key: "show", label: "給看" },
  { key: "hide", label: "不給看" },
  { key: "plain", label: "照平常" },
];
export default function WhoSheet({ ids, onDo, onClose }: SheetProps) {
  const { sp } = useTheme();
  const look = useLook(ids);
  const opt = useOptions();
  const [scope, setScope] = useState<ViewScope | typeof SAME>(SAME);
  const [rank, setRank] = useState<string>(SAME);
  const [president, setPresident] = useState(false);
  const [kinds, setKinds] = useState<Partial<Record<WatchKind, LibShow>>>({});
  const card = scope !== SAME || rank !== SAME;
  const some = Object.keys(kinds).length > 0;
  const save = () => {
    const steps: LibDo[] = [];
    if (card) steps.push({ do: "who", ...(scope === SAME ? {} : { scope }), ...(rank === SAME ? {} : { minRank: rank, presidentOk: president }) });
    if (some) steps.push({ do: "kinds", kinds });
    onDo(steps, "已改誰能看");
    return true;
  };
  return (
    <EditSheet title="誰能看" subtitle={sayLook(look)} saveLabel="套用" dirty={card || some} onSave={save} onClose={onClose}>
      {!look || !opt ? (
        <LoadingRow />
      ) : (
        <View style={{ gap: sp(18) }}>
          <FormBlock title={look.courses ? `課程（${look.courses} 門）` : "課程"} hint={look.courses ? "影片、相簿跟著它那一門課。" : "沒有勾到課程。影片、相簿跟著它那一門課，要改請勾那一門課。"}>
            <Select label="範圍" disabled={!look.courses} value={scope} options={[{ key: SAME, label: "不改" }, ...VIEW_SCOPES.map((k) => ({ key: k, label: VIEW_SCOPE_LABEL[k] }))]} onChange={(k) => setScope(k as ViewScope | typeof SAME)} />
            <Select label="獎銜限制" disabled={!look.courses} value={rank} options={[{ key: SAME, label: "不改" }, { key: "none", label: "不限獎銜" }, ...opt.ranks.map((r) => ({ key: r.code, label: `${r.name}以上` }))]} onChange={setRank} />
            {rank !== SAME && rank !== "none" ? <SwitchRow label="會長不受獎銜限制" value={president} onChange={setPresident} /> : null}
          </FormBlock>
          {look.owner ? (
            <FormBlock title="四種身分" hint="只改勾起來的這幾個；平常的規則在「四種身分看得到什麼」。">
              {WATCH_KINDS.map((k) => (
                <View key={k} style={{ gap: sp(6) }}>
                  <Text variant="callout" bold>
                    {WATCH_LABEL[k]}
                  </Text>
                  <SegmentTabs
                    perRow={4}
                    options={SHOWS}
                    value={kinds[k] ?? SAME}
                    onChange={(v) => {
                      const { [k]: _, ...rest } = kinds;
                      setKinds(v === SAME ? rest : { ...rest, [k]: v });
                    }}
                  />
                </View>
              ))}
            </FormBlock>
          ) : null}
        </View>
      )}
    </EditSheet>
  );
}
