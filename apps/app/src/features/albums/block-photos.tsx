/** 區塊的活動照片和短片：上傳、排順序、刪除。按了就生效，不用等「發布」。 */
import { View } from "react-native";
import { api, errorText, mutate, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, EmptyState, ErrorView, flashText, fromPic, IconButton, Img, SkeletonRows, SortList, Text, undoBar, type UndoInfo } from "@kit/ui";
import { clock, dayText } from "@shared/time.ts";
import type { BlockPhotos as Data, Photo } from "@shared/walk/center.ts";
import { sendShots, useSending } from "./send.ts";
import { SendingBar } from "./sending.tsx";

export default function BlockPhotos({ id, title, onClose }: { id: string; title: string; onClose: () => void }) {
  const { sp } = useTheme();
  const url = `/blocks/${id}/photos`;
  const { data: d, fail, reload } = useApi<Data>(url, { fresh: 0 });
  const busy = !!useSending(url);
  const fresh = () => refresh(url, "/courses", "/albums");
  const say = (e: unknown) => flashText(errorText(e), "bad");
  const order = (items: Photo[]) => void mutate<Data>(url, (v) => ({ ...v, items }), () => api("PUT", `${url}/order`, { ids: items.map((x) => x.id) })).catch(say);
  const drop = (x: Photo) =>
    void mutate<Data, { undo: UndoInfo }>(url, (v) => ({ ...v, items: v.items.filter((p) => p.id !== x.id) }), () => api("DELETE", `${url}/${x.id}`))
      .then((r) => undoBar(r.undo, fresh))
      .catch(say);
  // 剛加、還沒發布的區塊，伺服器還不認得。
  if (fail?.status === 404)
    return (
      <BottomSheet title="活動照片和短片" onClose={onClose}>
        <EmptyState compact icon="images-outline" title="先按一次「發布」" body="這個區塊是新的，發布以後才能放照片。" />
      </BottomSheet>
    );
  return (
    <BottomSheet title="活動照片和短片" subtitle={title || "這個區塊"} tall onClose={onClose}>
      {!d ? (
        fail ? <ErrorView compact fail={fail} onRetry={() => void reload()} /> : <SkeletonRows count={4} picture />
      ) : (
        <View style={{ gap: sp(14) }}>
          <Button fullWidth icon="add" label="加照片或短片" disabled={busy} why={busy ? "上一批還在傳" : undefined} onPress={() => void sendShots({ to: url, clip: d.clip, drop: (p) => `${url}/${p}`, fresh })} />
          <SendingBar to={url} />
          <Text tone="muted">{`一次可以選很多個。影片太長會自動取前 ${d.clip.sec} 秒。加了就會出現在課程頁的「活動照片」。`}</Text>
          {d.items.length ? (
            <SortList
              items={d.items}
              keyOf={(x) => x.id}
              label={(x) => `第 ${d.items.indexOf(x) + 1} 個`}
              onChange={order}
              render={(x, i) => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12), paddingVertical: sp(6) }}>
                  <Img {...fromPic(x.pic)} w={96} ratio={4 / 3} radius={8} style={{ width: sp(96) }} />
                  <View style={{ flex: 1 }}>
                    <Text>{x.video ? `短片　${clock(x.seconds ?? 0)}` : `第 ${i + 1} 張`}</Text>
                    <Text variant="caption" tone="muted">{x.on ? dayText(x.on) : dayText(x.at.slice(0, 10))}</Text>
                  </View>
                  <IconButton icon="trash-outline" label={`刪除第 ${i + 1} 個`} onPress={() => drop(x)} />
                </View>
              )}
            />
          ) : busy ? null : (
            <EmptyState compact icon="images-outline" title="還沒有照片" />
          )}
        </View>
      )}
    </BottomSheet>
  );
}
