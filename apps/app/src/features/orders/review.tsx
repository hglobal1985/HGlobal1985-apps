/** 要我審核的報名：一筆一筆按，或勾好幾筆一起按。審過的在另一個分頁。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useMore, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, EmptyState, ErrorView, Field, flashText, Icon, Menu, PersonRow, Pill, Press, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import { agoText } from "@shared/time.ts";
import { ORDER_LABEL, type ReviewPage, type ReviewRow, viaLabel } from "@shared/walk/order.ts";
import { BackSheet } from "./back-sheet.tsx";
import { personOf, TONE, TOUCHED } from "./say.ts";

export type Picked = { ids: string[]; set: (ids: string[]) => void };
const fresh = () => refresh(...TOUCHED);
/** 通過：按了就生效，通知晚幾秒才發，來得及復原。 */
export async function pass(ids: string[]): Promise<void> {
  try {
    const { undo } = await api<{ undo: UndoInfo }>("POST", "/orders/review", { ids, ok: true });
    await fresh();
    undoBar(undo, fresh);
  } catch (e) {
    flashText(errorText(e), "bad");
    await fresh();
  }
}
export function Review({ done, picked }: { done: boolean; picked: Picked }) {
  const { sp } = useTheme();
  const [q, setQ] = useState("");
  const [back, setBack] = useState<ReviewRow | null>(null);
  const [out, setOut] = useState<ReviewRow | null>(null);
  const { items, first, more, loadingMore, loading, fail, reload } = useMore<ReviewRow, ReviewPage>(withQuery("/orders/review", { state: done ? "done" : "pending", q: q.trim() || undefined }), { fresh: 5 });
  return (
    <View style={{ gap: sp(14) }}>
      {(first?.wait ?? 0) > 8 || done || q ? <Field label="" kind="search" value={q} onChange={setQ} placeholder="找名字、課名" clearable /> : null}
      {loading ? (
        <SkeletonRows count={4} />
      ) : fail && !items.length ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState icon="checkmark-circle" title={q ? "找不到" : done ? "還沒有審過的報名" : "都審完了"} body={q ? "換個名字或課名試試看。" : done ? "通過、退回的都會留在這裡。" : "有新的報名會通知你。"} />
      ) : (
        <CardGrid min={330} max={3}>
          {items.map((r) => (
            <One key={r.id} r={r} picked={picked} done={done} onBack={() => setBack(r)} onOut={() => setOut(r)} />
          ))}
        </CardGrid>
      )}
      {more ? <Button variant="secondary" label="看更多" loading={loadingMore} onPress={more} /> : null}
      {back ? <BackSheet ids={[back.id]} names={`${back.who.name}・${back.title}`} onClose={() => setBack(null)} onDone={() => void fresh()} /> : null}
      {out ? <BackSheet out ids={[out.id]} names={`${out.who.name}・${out.title}`} onClose={() => setOut(null)} onDone={() => void fresh()} /> : null}
    </View>
  );
}
function One({ r, picked, done, onBack, onOut }: { r: ReviewRow; picked: Picked; done: boolean; onBack: () => void; onOut: () => void }) {
  const { c, sp, sz } = useTheme();
  const [busy, setBusy] = useState(false);
  const on = picked.ids.includes(r.id);
  return (
    <Card gap={6} style={on ? { borderColor: c.accent, backgroundColor: c.accentSoft } : undefined}>
      <PersonRow
        person={personOf(r.who)}
        sub={r.up}
        right={
          done ? (
            r.state === "ok" ? <Menu items={[{ label: "移除上課資格", icon: "trash-outline", danger: true, onPress: onOut }]} /> : null
          ) : undefined
        }
      />
      <Press squeeze="row" href={`/me/orders/${r.id}`} label={`看這筆報名：${r.title}`}>
        <Text bold lines={2}>
          {r.title}
        </Text>
        <Text variant="caption" tone="muted" lines={2}>
          {[viaLabel(r.via, r.need), `${agoText(r.at)}送出`].join("・")}
        </Text>
      </Press>
      {done ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: 32 }}>
          <Pill label={ORDER_LABEL[r.state]} tone={TONE[r.state]} />
          <Text variant="caption" tone="muted" lines={3} style={{ flex: 1 }}>
            {[r.by && `${r.by} 審`, r.doneAt && agoText(r.doneAt), r.why].filter(Boolean).join("・")}
          </Text>
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
          <Press role="checkbox" aria-checked={on} label={on ? "不選這一筆" : "選這一筆"} onPress={() => picked.set(on ? picked.ids.filter((x) => x !== r.id) : [...picked.ids, r.id])} style={{ width: sz(44), height: sz(44), alignItems: "center", justifyContent: "center" }}>
            <Icon name={on ? "checkbox" : "square-outline"} size={26} color={on ? c.accentText : c.textMuted} />
          </Press>
          <View style={{ flex: 1 }}>
            <Button variant="cancel" size="small" fullWidth label="退回" onPress={onBack} />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              size="small"
              fullWidth
              label="通過"
              loading={busy}
              onPress={() => {
                setBusy(true);
                void pass([r.id]).finally(() => setBusy(false));
              }}
            />
          </View>
        </View>
      )}
    </Card>
  );
}
