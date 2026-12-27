/** 誰用了多少：用最多的在前面；按一位可以看細目、個別指定容量。 */
import { useDeferredValue, useMemo, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, CardGrid, Chips, EmptyState, ErrorView, Field, lazyPart, ListRow, Press, ProgressBar, SkeletonRows, Text } from "@kit/ui";
import { bytesText, gbText, type LockerAdmin, type LockerStat, type LockerStats } from "@shared/locker.ts";
import { norm } from "@shared/text.ts";
import { agoText } from "@shared/time.ts";
import { whoText } from "../parts/person-pick.tsx";
import { partsText, shareOf, sorted, type SortKey, SORTS } from "./say.ts";

const QuotaSheet = lazyPart(() => import("./quota-sheet"));
const STEP = 40;
const num = (n: number): string => n.toLocaleString("en-US");
export const quotaSay = (x: LockerStat): string =>
  x.quota.from === "founder" ? "不限（寰宇系統創辦人）" : x.quota.from === "given" ? `${gbText(x.quota.gb ?? 0)}（個別指定）` : x.quota.from === "rank" ? gbText(x.quota.gb ?? 0) : x.quota.from === "none" ? "獎銜還沒到，不能再放" : "暫時不知道多大";
export function Usage({ used }: { used: LockerAdmin["used"] }) {
  const { data, fail, loading, reload } = useApi<LockerStats>("/admin/locker/stats", { fresh: 60 });
  const [q, setQ] = useState("");
  const [by, setBy] = useState<SortKey>("bytes");
  const [show, setShow] = useState(STEP);
  const [open, setOpen] = useState<LockerStat | null>(null);
  const word = useDeferredValue(norm(q));
  const find = (t: string) => {
    setQ(t);
    setShow(STEP);
  };
  const list = useMemo(() => sorted((data?.rows ?? []).filter((x) => !word || norm(`${x.person.name} ${x.person.code ?? ""} ${x.person.center}`).includes(word)), by), [data, word, by]);
  return (
    <>
      <CardGrid min={104} max={3} gap={8}>
        <Num v={num(used.people)} label="位有放東西" />
        <Num v={num(used.files)} label="個檔案" />
        <Num v={bytesText(used.bytes)} label="一共用了" />
      </CardGrid>
      {data?.inbox.fail ? (
        <Card gap={0}>
          <ListRow icon="alert-circle-outline" title={`這七天有 ${num(data.inbox.fail)} 則從 LINE 傳來的沒存成`} subtitle="到「官方 LINE」看狀況" href="/admin/line" onPress={() => go("/admin/line")} />
        </Card>
      ) : null}
      <Field kind="search" label="找人" value={q} onChange={find} placeholder="名字、編號、中心" />
      <Chips scroll options={SORTS} value={by} onChange={setBy} />
      {!data ? (
        loading ? (
          <SkeletonRows />
        ) : (
          <ErrorView fail={fail!} onRetry={reload} />
        )
      ) : !list.length ? (
        <EmptyState compact icon="cloud-outline" title={q ? `找不到「${q}」` : "還沒有人放東西"} />
      ) : (
        <Card gap={0}>
          {list.slice(0, show).map((x, i) => (
            <Row key={x.person.id} x={x} line={i < Math.min(show, list.length) - 1} onPress={() => setOpen(x)} />
          ))}
        </Card>
      )}
      {list.length > show ? (
        <View style={{ alignItems: "center" }}>
          <Button variant="secondary" label={`再看 ${Math.min(STEP, list.length - show)} 位`} onPress={() => setShow(show + STEP)} />
        </View>
      ) : null}
      {open ? <QuotaSheet was={{ person: open.person, gb: open.quota.from === "given" ? open.quota.gb : null, note: open.note, start: open.quota.gb ?? undefined, now: `${bytesText(open.bytes)}，上限 ${quotaSay(open)}` }} onClose={() => setOpen(null)} /> : null}
    </>
  );
}
function Num({ v, label }: { v: string; label: string }) {
  return (
    <Card gap={0}>
      <Text variant="title">{v}</Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </Card>
  );
}
function Row({ x, line, onPress }: { x: LockerStat; line: boolean; onPress: () => void }) {
  const { c, sp } = useTheme();
  const share = shareOf(x);
  const full = share !== null && share >= 0.9;
  return (
    <Press squeeze="row" disabled={x.quota.from === "founder"} label={`${x.person.name}，用了 ${bytesText(x.bytes)}，上限 ${quotaSay(x)}`} onPress={onPress} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(10), borderBottomWidth: line ? 1 : 0, borderColor: c.border }}>
      <Avatar name={x.person.name} src={x.person.avatar} />
      <View style={{ flex: 1, minWidth: 0, gap: sp(3) }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(8) }}>
          <Text bold lines={1} style={{ flex: 1 }}>
            {x.person.name}
          </Text>
          <Text bold tone={full ? "danger" : undefined}>
            {bytesText(x.bytes)}
          </Text>
        </View>
        {share === null ? null : <ProgressBar height={6} value={share} color={full ? c.danger : undefined} label={`用了 ${Math.round(share * 100)}%`} />}
        <Text variant="caption" tone="muted" lines={2}>
          {[whoText(x.person), `上限 ${quotaSay(x)}`].filter(Boolean).join("・")}
        </Text>
        <Text variant="caption" tone="muted" lines={2}>
          {[partsText(x), x.last ? `${agoText(x.last)}放的` : "", x.line ? "綁了 LINE" : ""].filter(Boolean).join("・")}
        </Text>
      </View>
    </Press>
  );
}
