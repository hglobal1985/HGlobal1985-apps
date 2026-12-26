/** 整理空間：每一類佔多少、內容一模一樣的、很久沒有人打開的。刪掉的進回收桶，30 天內可以拿回來。 */
import { useState } from "react";
import { View } from "react-native";
import { refresh, useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, ErrorView, ListRow, Section, SkeletonRows, Text } from "@kit/ui";
import { bytesText, type LockerFile, type LockerTidy, QUIET_DAYS } from "@shared/locker.ts";
import { remove } from "./acts.ts";
import { BinSheet } from "./bin-sheet.tsx";
import { filePath, TABS } from "./core.ts";
import { Pic } from "./parts.tsx";

/** 一列：按左邊打開來看，按右邊刪除。 */
function Line({ f, note, busy, onDrop }: { f: LockerFile; note: string; busy: boolean; onDrop: (f: LockerFile) => void }) {
  const { sp } = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ListRow leading={<Pic file={f} />} title={f.name} subtitle={note} href={filePath(f.id)} right={<View />} />
      </View>
      <Button size="small" variant="danger" label="刪除" disabled={busy} onPress={() => onDrop(f)} />
    </View>
  );
}
const dayText = (at: string) => at.slice(0, 10).replaceAll("-", "/");
export function TidySheet({ owner, onClose }: { owner: string; onClose: () => void }) {
  const { c, sp } = useTheme();
  const { data: d, fail, reload } = useApi<LockerTidy>(withQuery("/locker/tidy", { owner }), { fresh: 0 });
  const [bin, setBin] = useState(false);
  const [busy, setBusy] = useState(false);
  const drop = async (f: LockerFile) => {
    setBusy(true);
    await remove(owner, [f]).catch(() => undefined);
    await refresh("/locker/tidy");
    setBusy(false);
  };
  const total = d?.tabs.reduce((n, t) => n + t.bytes, 0) ?? 0;
  return (
    <BottomSheet title="整理空間" subtitle="刪掉的會先放進回收桶，30 天內可以拿回來" tall onClose={onClose}>
      {!d ? (
        fail ? <ErrorView compact fail={fail} onRetry={() => void reload()} /> : <SkeletonRows count={6} />
      ) : (
        <View style={{ gap: sp(20) }}>
          <Section title="每一類佔多少" icon="pie-chart-outline" gap={0}>
            {d.tabs.map((t) => (
              <View key={t.key} style={{ paddingVertical: sp(8), gap: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", gap: sp(10) }}>
                  <Text>{`${TABS.find((x) => x.key === t.key)!.label}　${t.n} 個`}</Text>
                  <Text bold>{t.bytes ? bytesText(t.bytes) : "不佔空間"}</Text>
                </View>
                <View style={{ height: 6, borderRadius: 3, backgroundColor: c.surfaceMuted, overflow: "hidden" }}>
                  <View style={{ height: 6, borderRadius: 3, backgroundColor: c.accent, width: `${total ? (t.bytes / total) * 100 : 0}%` }} />
                </View>
              </View>
            ))}
            <ListRow icon="trash-outline" title="回收桶" subtitle={d.bin.n ? `${d.bin.n} 個，${bytesText(d.bin.bytes)}` : "是空的"} onPress={() => setBin(true)} />
          </Section>
          <Section title="內容一模一樣的" icon="copy-outline" gap={0}>
            {d.twins.length ? (
              <>
                <Text tone="muted">{`每一組只留一個，可以省 ${bytesText(d.twinBytes)}。`}</Text>
                {d.twins.map((g) => (
                  <View key={g[0]!.id} style={{ borderTopWidth: 1, borderColor: c.border, marginTop: sp(8), paddingTop: sp(8) }}>
                    {g.map((f, i) => (
                      <Line key={f.id} f={f} note={`${i ? "又存了一次" : "最早存的"}・${dayText(f.at)}・${bytesText(f.bytes)}`} busy={busy} onDrop={(x) => void drop(x)} />
                    ))}
                  </View>
                ))}
              </>
            ) : (
              <EmptyState compact icon="checkmark-circle-outline" title="沒有重複的檔案" />
            )}
          </Section>
          <Section title="很久沒有人打開的" icon="time-outline" gap={0}>
            {d.quiet.n ? (
              <>
                <Text tone="muted">{`放了 ${QUIET_DAYS} 天以上、從來沒有人打開過：${d.quiet.n} 個，${bytesText(d.quiet.bytes)}。${d.quiet.n > d.quiet.items.length ? `先列最大的 ${d.quiet.items.length} 個。` : ""}`}</Text>
                {d.quiet.items.map((f) => (
                  <Line key={f.id} f={f} note={`${dayText(f.at)}・${bytesText(f.bytes)}`} busy={busy} onDrop={(x) => void drop(x)} />
                ))}
              </>
            ) : (
              <EmptyState compact icon="checkmark-circle-outline" title="每個檔案都有人看過" />
            )}
          </Section>
        </View>
      )}
      {bin ? <BinSheet owner={owner} onClose={() => (setBin(false), void refresh("/locker/tidy"))} /> : null}
    </BottomSheet>
  );
}
