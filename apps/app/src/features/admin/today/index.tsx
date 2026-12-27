/** 今天要處理的事：要決定的一張一張來，下面是正在幫你做的事和網站狀態。電腦分三欄：清單、明細、狀態。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { shadow, useLayout, useTheme } from "@kit/theme";
import { Card, CountPill, EmptyState, ErrorView, Icon, lazyPart, Press, SkeletonRows, Text } from "@kit/ui";
import type { TodayPage } from "@shared/admin.ts";
import { agoText, dateLine } from "@shared/time.ts";
import { AdminScreen } from "../screen.tsx";
import { TODAY, useAct } from "./act.tsx";
import { Aside } from "./aside.tsx";
import { Badge, TaskCard, type CardUse } from "./card.tsx";
import { Deck } from "./deck.tsx";
import { leftOf, packsOf, tasksOf, type Pack, type Task } from "./model.ts";

const Together = lazyPart(() => import("./together.tsx"));

/** 清單和明細分兩欄、三欄的寬度（中間這一塊的，不是整個視窗）。 */
const TWO = 700;
const THREE = 1040;

export default function Today() {
  const { sp } = useTheme();
  const { width, gutter } = useLayout();
  const { data, fail, loading, reload } = useApi<TodayPage>(TODAY, { poll: 60, fresh: 10 });
  const [later, setLater] = useState<string[]>([]);
  const [at, setAt] = useState<string | null>(null);
  const { press, pressAll, sheet } = useAct();
  const [open, setOpen] = useState<string | null>(null);
  const tasks = data ? tasksOf(data, later) : [];
  const now = tasks.find((t) => t.key === at) ?? tasks[0];
  const left = data ? leftOf(data) : 0;
  const cols = width >= THREE ? 3 : width >= TWO ? 2 : 1;
  const use = (t: Task): CardUse => ({
    onPress: (b) => {
      // 換到下一件；清單最後一件就回到第一件。要先說一句話的留在原地，送出去才換。
      if (!b.ask) setAt(tasks[tasks.indexOf(t) + 1]?.key ?? null);
      press(t, b);
    },
    onOpen: () => t.link && go(t.link),
    onLater: () => {
      setAt(tasks[tasks.indexOf(t) + 1]?.key ?? null);
      setLater((l) => [...l.filter((k) => k !== t.key), t.key]);
    },
  });
  const packs = data ? packsOf(data, tasks) : [];
  const pack = packs.find((p) => p.kind === open);
  const many = packs.length ? <Packs list={packs} onOpen={(p) => (p.link ? go(p.link) : setOpen(p.kind))} /> : null;
  const none = <Done down={data?.down ?? []} />;
  const down = data?.down.length && tasks.length ? <Down list={data.down} /> : null;
  return (
    <AdminScreen home title="今天要處理" sub={cols === 1 ? dateLine() : undefined} count={cols === 1 ? undefined : left} onRefresh={reload}>
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : cols === 1 ? (
        <View style={{ gap: sp(22) }}>
          {now ? (
            <View style={{ gap: sp(14) }}>
              <Deck t={now} behind={tasks.length - 1} use={use(now)} width={width} />
              <Hint t={now} left={left} />
              {many}
            </View>
          ) : (
            none
          )}
          {down}
          <Aside row site={data.site} doing={data.doing} />
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: sp(18) }}>
          <View style={{ flex: cols === 3 ? 38 : 42, minWidth: 0, gap: sp(10) }}>
            {many}
            {tasks.map((t) => (
              <Row key={t.key} t={t} on={t === now} onPress={() => setAt(t.key)} />
            ))}
            {left > tasks.length ? (
              <Text variant="caption" tone="muted" center>
                還有 {left - tasks.length} 件，處理完這些會接著出現
              </Text>
            ) : null}
            {!tasks.length && cols === 3 ? null : down}
          </View>
          <View style={{ flex: cols === 3 ? 49 : 58, minWidth: 0, gap: sp(18), maxWidth: width - gutter }}>
            {now ? (
              <>
                <TaskCard key={now.key} wide t={now} use={use(now)} />
                <Text variant="caption" tone="muted" center>
                  按下去就生效，5 秒內都可以按「復原」。
                </Text>
              </>
            ) : (
              none
            )}
            {cols === 2 ? <Aside row site={data.site} doing={data.doing} /> : null}
          </View>
          {cols === 3 ? (
            <View style={{ flex: 29, minWidth: 0 }}>
              <Aside site={data.site} doing={data.doing} />
            </View>
          ) : null}
        </View>
      )}
      {sheet}
      {pack?.list.length ? <Together list={pack.list} total={pack.n} onAct={pressAll} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
/** 卡片下面那一行：怎麼滑、還有幾件。 */
function Hint({ t, left }: { t: Task; left: number }) {
  const { c, sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
      <Icon name="ph-hand-swipe-right-fill" size={18} color={c.accentText} />
      <Text variant="caption" tone="muted" lines={2} style={{ flex: 1 }}>
        往右滑＝{t.main?.label ?? "去看看"}，往左滑＝{t.no?.label ?? "晚點再看"}
      </Text>
      <Text variant="callout" bold>
        還有 {left} 件
      </Text>
    </View>
  );
}
/** 同一種有很多件的：一次處理完。 */
function Packs({ list, onOpen }: { list: readonly Pack[]; onOpen: (p: Pack) => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Card gap={0} style={{ paddingVertical: sp(6) }}>
      {list.map((p, i) => (
        <Press key={p.kind} squeeze="row" label={`${p.label} ${p.n} 件，一起處理`} onPress={() => onOpen(p)} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(56), borderTopWidth: i ? 1 : 0, borderColor: c.border }}>
          <Badge t={p} size={36} />
          {/* 平板直式這一欄比較窄：種類的名稱留給它先放，「一起處理」不可以被擠成直的一排字。 */}
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(8) }}>
            <Text bold lines={2} style={{ flexShrink: 1 }}>
              {p.label}
            </Text>
            <CountPill count={p.n} tone="muted" />
          </View>
          <Text variant="callout" tone="accent" bold lines={1} style={{ flexShrink: 0 }}>
            一起處理
          </Text>
          <Icon name="ph-caret-right-bold" size={16} color={c.accentText} />
        </Press>
      ))}
    </Card>
  );
}
function Row({ t, on, onPress }: { t: Task; on: boolean; onPress: () => void }) {
  const { c, sp } = useTheme();
  return (
    <Press squeeze="row" onPress={onPress} aria-current={on || undefined} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), backgroundColor: c.surface, borderRadius: 22, borderWidth: 2.5, borderColor: on ? c.accent : "transparent", padding: sp(12), boxShadow: on ? shadow.card : undefined, opacity: on ? 1 : 0.86 }}>
      <Badge t={t} size={42} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="caption" tone="muted" lines={1}>
          {[t.label, agoText(t.at)].filter(Boolean).join("・")}
        </Text>
        <Text bold lines={2}>
          {t.title}
        </Text>
      </View>
    </Press>
  );
}
function Done({ down }: { down: string[] }) {
  return down.length ? (
    <EmptyState icon="cloud-offline" title={`${down.join("、")}現在讀不到`} body="等一下會自動再試，不是已經處理完了。" />
  ) : (
    <EmptyState icon="ph-sun-horizon-fill" title="今天都處理完了" body="有新的事會自動出現在這裡。" />
  );
}
function Down({ list }: { list: string[] }) {
  return (
    <Text variant="caption" tone="danger">
      {list.join("、")}現在讀不到，等一下會自動再試。
    </Text>
  );
}
