/** 檔案庫的回收桶：直接放進來的檔案刪掉以後先放這裡 30 天。課程裡的檔案不會在這裡（在課程裡刪）。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, confirmDanger, EmptyState, ErrorView, flashText, SkeletonRows, Text } from "@kit/ui";
import { DEPOT } from "@shared/depot.ts";
import type { LockerFile } from "@shared/locker.ts";
import { dayDiff, twDay } from "@shared/time.ts";
import { factsOf, TOUCHED } from "./part.ts";
import { FilePic } from "./pics.tsx";

type Gone = LockerFile & { gone: string };
const KEEP = 30;
export default function BinSheet({ onClose }: { onClose: () => void }) {
  const { data, fail, loading, reload } = useApi<{ items: Gone[] }>(`/locker/bin?owner=${DEPOT}`, { fresh: 0 });
  const [busy, setBusy] = useState("");
  const run = async (key: string, path: string, files: string[], said: string) => {
    setBusy(key);
    try {
      await api("POST", path, { files, owner: DEPOT });
      flashText(said);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy("");
    void refresh(...TOUCHED);
  };
  const back = (f: Gone) => void run(`b${f.id}`, "/locker/restore", [f.id], "拿回來了");
  const drop = async (list: Gone[]) => {
    if (await confirmDanger(list.length === 1 ? `永久刪除「${list[0]!.name}」` : `永久刪除這 ${list.length} 個檔案`, "刪了就救不回來。", "永久刪除")) void run(list.length === 1 ? `d${list[0]!.id}` : "all", "/depot/purge", list.map((f) => f.id), "已永久刪除");
  };
  const items = data?.items ?? [];
  return (
    <BottomSheet title="回收桶" subtitle="放 30 天，之後自動清掉" tall onClose={onClose}>
      {loading ? (
        <SkeletonRows />
      ) : !data ? (
        <ErrorView fail={fail!} onRetry={reload} />
      ) : !items.length ? (
        <EmptyState icon="ph-trash" title="回收桶是空的" />
      ) : (
        <>
          {items.map((f) => (
            <Row key={f.id} f={f} busy={busy} back={() => back(f)} drop={() => void drop([f])} />
          ))}
          {items.length > 1 ? <Button fullWidth variant="danger" icon="trash-outline" label="清空回收桶" loading={busy === "all"} disabled={!!busy} onPress={() => void drop(items)} /> : null}
        </>
      )}
    </BottomSheet>
  );
}
function Row({ f, busy, back, drop }: { f: Gone; busy: string; back: () => void; drop: () => void }) {
  const { c, sp } = useTheme();
  const left = Math.max(0, KEEP - dayDiff(twDay(Date.parse(f.gone)), twDay()));
  return (
    <View style={{ gap: sp(8), paddingVertical: sp(10), borderBottomWidth: 1, borderColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <FilePic f={{ kind: f.kind, pic: f.thumb ? { src: f.thumb } : null }} w={60} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="callout" bold lines={2}>
            {f.name}
          </Text>
          <Text variant="caption" tone="muted">
            {[factsOf({ kind: f.kind, seconds: f.seconds, size: f.bytes }), left ? `${left} 天後清掉` : "今天會清掉"].join("・")}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="danger" label="永久刪除" loading={busy === `d${f.id}`} disabled={!!busy} onPress={drop} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth size="small" variant="secondary" icon="ph-arrow-counter-clockwise-bold" label="拿回來" loading={busy === `b${f.id}`} disabled={!!busy} onPress={back} />
        </View>
      </View>
    </View>
  );
}
