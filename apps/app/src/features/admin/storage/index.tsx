/** 儲存空間：全部的檔案多大、哪一種最佔、哪個中心最多、長大得快不快。每天半夜數一次，打開不用等。 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Card, EmptyState, ErrorView, flashText, lazyPart, ListRow, Section, SkeletonRows, Text } from "@kit/ui";
import { twdText } from "@shared/cost.ts";
import { movedAdmin } from "@shared/pages/index.ts";
import { type FileRole, grewOf, monthUsd, type StoragePage, yearLater } from "@shared/storage.ts";
import { agoText } from "@shared/time.ts";
import { DayBars } from "../parts/day-bars.tsx";
import { Meters } from "../parts/meters.tsx";
import { AdminScreen } from "../screen.tsx";
import { partOf, roleOf, size, STORAGE, typesText } from "./part.ts";

const RoleSheet = lazyPart(() => import("./role-sheet"));
export default function Storage() {
  const { sp, sz } = useTheme();
  const { width } = useLayout();
  const [asked, setAsked] = useState(false);
  const { data: p, fail, loading, reload } = useApi<StoragePage>(STORAGE, { fresh: 0, poll: asked ? 15 : 0 });
  const [role, setRole] = useState<FileRole | null>(null);
  if (asked && p && !p.busy) setAsked(false);
  const count = async () => {
    setAsked(true);
    try {
      await api("POST", STORAGE, {});
      flashText("開始數了，大約一分鐘");
      await reload();
    } catch (e) {
      setAsked(false);
      flashText(errorText(e), "bad");
    }
  };
  if (!p) return <AdminScreen code="storage" onRefresh={reload}>{loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />}</AdminScreen>;
  const busy = asked || p.busy;
  const again = <Button size="small" variant="secondary" icon="ph-arrows-clockwise-bold" label="重新數" loading={busy} onPress={() => void count()} />;
  if (!p.at)
    return (
      <AdminScreen code="storage" onRefresh={reload}>
        <EmptyState icon="ph-hard-drives-fill" title={busy ? "正在數" : "還沒有數過"} body={busy ? "大約一分鐘，好了會自己出現。" : "每天半夜會自動數一次，也可以現在就數。"} />
        {busy ? null : <View style={{ alignItems: "center" }}>{again}</View>}
      </AdminScreen>
    );
  const two = width >= sz(860);
  const col = { ...(two ? { flex: 1 } : null), minWidth: 0, gap: sp(20) };
  return (
    <AdminScreen code="storage" onRefresh={reload}>
      <View style={{ flexDirection: two ? "row" : "column", gap: sp(20), alignItems: two ? "flex-start" : "stretch" }}>
        <View style={col}>
          <Sum p={p} again={again} />
          <Roles p={p} pick={setRole} />
        </View>
        <View style={col}>
          <Owners p={p} />
          <Biggest p={p} />
          <Growth p={p} />
          <Links />
        </View>
      </View>
      {role ? <RoleSheet p={p} role={role} onClose={() => setRole(null)} /> : null}
    </AdminScreen>
  );
}
function Sum({ p, again }: { p: StoragePage; again: ReactNode }) {
  const { c, sp, tint } = useTheme();
  const grew = grewOf(p.days);
  const later = yearLater(p.bytes, grew);
  const moved = grew && Math.abs(grew.bytes) >= 1024 ** 2 ? `比 ${grew.days} 天前${grew.bytes > 0 ? "多" : "少"} ${size(Math.abs(grew.bytes))}。` : "";
  return (
    <Card style={{ gap: sp(12) }}>
      <Text variant="title">
        全部的檔案一共 {size(p.bytes)}，一個月大約 {twdText(monthUsd(p.bytes))}。
      </Text>
      {moved || later ? (
        <Text variant="callout" tone="muted">
          {moved}
          {later ? `照這個速度，一年後大約 ${size(later)}、一個月 ${twdText(monthUsd(later))}。` : ""}
        </Text>
      ) : null}
      <View aria-hidden style={{ flexDirection: "row", gap: 2, height: 14, borderRadius: 7, overflow: "hidden", backgroundColor: c.surfaceMuted }}>
        {p.roles.map((r) => (
          <View key={r.key} style={{ flexGrow: r.bytes, minWidth: 2, backgroundColor: tint(roleOf(r.key).color) }} />
        ))}
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Text variant="caption" tone="muted" style={{ flex: 1 }}>
          {p.files.toLocaleString("en-US")} 個檔案・{agoText(p.at!)}數的。前 10 GB 免費。
        </Text>
        {again}
      </View>
    </Card>
  );
}
function Roles({ p, pick }: { p: StoragePage; pick: (r: FileRole) => void }) {
  const { tint } = useTheme();
  return (
    <Section title="哪一種最佔空間" look="plain">
      <Card>
        <Meters list={p.roles.map((r) => ({ key: r.key, label: roleOf(r.key).label, v: r.bytes, say: size(r.bytes), sub: [partOf(r.bytes, p.bytes), typesText(r) || `${r.files.toLocaleString("en-US")} 個`].join("・"), color: tint(roleOf(r.key).color), onPress: () => pick(r.key) }))} />
      </Card>
    </Section>
  );
}
function Owners({ p }: { p: StoragePage }) {
  const [all, setAll] = useState(false);
  const list = p.owners.filter((o) => o.key.startsWith("u:"));
  if (!list.length) return null;
  const rest = p.owners.filter((o) => !o.key.startsWith("u:"));
  return (
    <Section title="各中心用了多少" look="plain">
      <Card>
        <Meters list={(all ? list : list.slice(0, 6)).map((o) => ({ key: o.key, label: o.name, v: o.bytes, say: size(o.bytes), sub: `${o.files.toLocaleString("en-US")} 個檔案`, path: o.path }))} />
        {list.length > 6 && !all ? <Button variant="ghost" size="small" label={`看全部 ${list.length} 個中心`} onPress={() => setAll(true)} /> : null}
        <Text variant="caption" tone="muted">
          算課程主辦的中心，加上中心自己的照片和課表。其他的：{rest.map((o) => `${o.name} ${size(o.bytes)}`).join("、")}。
        </Text>
      </Card>
    </Section>
  );
}
function Biggest({ p }: { p: StoragePage }) {
  const list = p.big.filter((b) => b.role !== "trash").slice(0, 6);
  return list.length ? (
    <Section title="最大的檔案" look="plain">
      <Card gap={0}>
        {list.map((b, i) => (
          <ListRow key={i} dense line={i < list.length - 1} title={b.name} subtitle={b.sub || roleOf(b.role).label} href={b.path ?? undefined} right={<Text variant="callout" bold>{size(b.bytes)}</Text>} />
        ))}
      </Card>
    </Section>
  ) : null;
}
/** 每天多了多少：前後兩天相減，少掉的那天寫在字裡，不畫負的。 */
function Growth({ p }: { p: StoragePage }) {
  const list = p.days.slice(1).map((d, i) => ({ day: d.day, n: d.bytes - p.days[i]!.bytes })).slice(-30).map((d) => ({ day: d.day, v: Math.max(0, d.n), say: `${Number(d.day.slice(5, 7))}/${Number(d.day.slice(8))}：${Math.abs(d.n) < 1024 ? "沒有變" : `${d.n > 0 ? "多了" : "少了"} ${size(Math.abs(d.n))}`}` }));
  const [pick, setPick] = useState(list.at(-1)?.day ?? "");
  if (list.length < 2) return null;
  return (
    <Section title="每天多了多少" look="plain">
      <Card gap={8}>
        <Text variant="callout" bold aria-live="polite">
          {(list.find((d) => d.day === pick) ?? list.at(-1)!).say}
        </Text>
        <DayBars days={list} pick={pick} onPick={setPick} label="每天多了多少檔案" />
      </Card>
    </Section>
  );
}
function Links() {
  // 還沒做好的那一頁先不出現（舊網址對得到新頁才有）。
  const unused = movedAdmin("/admin/unused-images");
  const quota = movedAdmin("/admin/locker-quota");
  return (
    <Card gap={0}>
      <ListRow dense line={!!(unused || quota)} title="圖片畫質" subtitle="傳上來的圖片、短影片要壓到多小" href="/admin/pictures" />
      {unused ? <ListRow dense line={!!quota} title="沒有人在用的檔案" subtitle="看有哪些、可以清掉" href={unused} /> : null}
      {quota ? <ListRow dense title="雲端檔案每個人能放多少" href={quota} /> : null}
    </Card>
  );
}
