/** 大家填的上手和會後會寫法不一樣（王老師、王範例）時，把兩組併成一組；併錯了可以拆出來。會員填的字不會變。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, ErrorView, Field, FormBlock, List, ListRow, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import type { HelpGroup } from "@shared/id-api.ts";
import { norm } from "@shared/text.ts";
import { act, idGet } from "../data.ts";
import { GroupPick } from "./helper-sheet.tsx";

type Kind = "platinum" | "diamond" | "meeting";
const KINDS: { key: Kind; label: string }[] = [{ key: "platinum", label: "上手白金" }, { key: "diamond", label: "上手鑽石" }, { key: "meeting", label: "會後會" }];
export function Groups() {
  const { sp } = useTheme();
  const [kind, setKind] = useStay<Kind>("kind", "platinum");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const { data, fail, loading, reload } = useApi<{ groups: HelpGroup[] }>(idGet("assist/groups", { kind }));
  const list = (data?.groups ?? []).filter((g) => !q || [g.label, ...g.writings.map((w) => w.text)].some((t) => norm(t).includes(norm(q))));
  const now = data?.groups.find((g) => g.key === open);
  return (
    <View style={{ gap: sp(12) }}>
      <SegmentTabs<Kind> options={KINDS} value={kind} onChange={setKind} />
      <Field kind="search" value={q} onChange={setQ} placeholder="打名字找一組" clearable />
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : (
        <List
          items={list} keyOf={(g) => g.key} rowHeight={64} empty={<EmptyState icon="people-outline" title="沒有這一組" compact />}
          render={(g) => <ListRow title={g.label} subtitle={[`${g.members} 位`, g.writings.length > 1 ? `有 ${g.writings.length} 種寫法` : ""].filter(Boolean).join("・")} onPress={() => setOpen(g.key)} line />}
        />
      )}
      {now ? <GroupSheet g={now} kind={kind} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}
function GroupSheet({ g, kind, onClose }: { g: HelpGroup; kind: Kind; onClose: () => void }) {
  const [busy, setBusy] = useState("");
  const run = async (key: string, path: string, body: object, say: string) => {
    if (busy) return;
    setBusy(key);
    const ok = await act(path, { kind, ...body }, say);
    setBusy("");
    if (ok && key === "merge") onClose();
  };
  return (
    <BottomSheet title={g.label} subtitle={`${g.members} 位會員`} tall onClose={onClose}>
      {g.writings.length > 1 ? (
        <FormBlock title="這一組的寫法">
          <View>
            {g.writings.map((w) => (
              <ListRow
                key={w.key} dense title={w.text} subtitle={`${w.members} 位這樣寫`} line
                right={w.key === g.key ? undefined : <Button size="small" variant="ghost" label="拆出來" loading={busy === w.key} onPress={() => void run(w.key, "assist/split", { key: w.key }, "拆出來了")} />}
              />
            ))}
          </View>
        </FormBlock>
      ) : null}
      <FormBlock title="和哪一組是同一組" hint="點了就併過去，名稱用點的那一組。">
        <GroupPick kind={kind} skip={g.key} onPick={(to) => void run("merge", "assist/merge", { from: g.key, to: to.key }, `併進「${to.label}」了`)} />
        {busy === "merge" ? <Text tone="muted">正在併…</Text> : null}
      </FormBlock>
    </BottomSheet>
  );
}
