/** 回收桶：刪掉的檔案留 30 天，一個一個拿回來。 */
import { api, errorText, refresh, useApi, withQuery } from "@kit/data";
import { BottomSheet, Button, EmptyState, ErrorView, flashText, List, ListRow, SkeletonRows } from "@kit/ui";
import type { LockerFile } from "@shared/locker.ts";
import { dayDiff, twDay } from "@shared/time.ts";
import { Pic } from "./parts.tsx";

type Gone = LockerFile & { /** 哪一天刪的。 */ gone: string };
const DAYS = 30;
export function BinSheet({ owner, onClose }: { owner: string; onClose: () => void }) {
  const path = withQuery("/locker/bin", { owner });
  const { data, fail, reload } = useApi<{ items: Gone[] }>(path);
  const back = async (f: Gone) => {
    try {
      await api("POST", "/locker/restore", { files: [f.id], owner });
      refresh("/locker/");
      flashText(`「${f.name}」拿回來了`, "good");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  const left = (f: Gone) => Math.max(1, DAYS - dayDiff(twDay(Date.parse(f.gone)), twDay(Date.now())));
  return (
    <BottomSheet title="回收桶" subtitle="刪掉的檔案留 30 天" tall onClose={onClose}>
      {data ? (
        <List
          items={data.items}
          keyOf={(f) => f.id}
          rowHeight={64}
          empty={<EmptyState compact icon="trash-outline" title="回收桶是空的" />}
          render={(f) => <ListRow leading={<Pic file={f} />} title={f.name} subtitle={`還會留 ${left(f)} 天`} right={<Button size="small" variant="secondary" label="拿回來" onPress={() => void back(f)} />} />}
        />
      ) : fail ? (
        <ErrorView compact fail={fail} onRetry={() => void reload()} />
      ) : (
        <SkeletonRows count={5} picture />
      )}
    </BottomSheet>
  );
}
