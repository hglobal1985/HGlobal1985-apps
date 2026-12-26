/** 區塊的活動照片和短片：加了、刪了、換順序都馬上生效（不用等發布）；課程頁最下面的「活動照片」看得到。 */
import { useState } from "react";
import { View } from "react-native";
import type { Photo } from "@shared/walk/center.ts";
import { api, errorText, mutate, peek, put, refresh, RequestError, upload, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, CardGrid, flashText, fromPic, Icon, Img, LoadingRow, Menu, pickImages, Pill, Press, SkeletonRows, Text, undoBar, type UndoInfo } from "@kit/ui";
import { sendClip } from "@/features/albums/clip-up.ts";
import { Hint } from "./parts.tsx";

type Data = { items: Photo[]; edit: boolean };

export default function BlockPhotos({ id }: { id: string }) {
  const { c, sp } = useTheme();
  const url = `/blocks/${id}/photos`;
  const { data, error, fail } = useApi<Data>(url);
  const [busy, setBusy] = useState("");
  // 剛加、還沒發布的區塊，伺服器還不認得。
  if (fail?.status === 404) return <Hint>這個區塊先發布，再回來放照片。</Hint>;
  if (!data) return error ? <Hint>{errorText(error)}</Hint> : <SkeletonRows count={1} />;
  const say = (e: unknown) => flashText(errorText(e), "bad");
  const { items } = data;
  const add = async () => {
    const list = await pickImages({ many: true, max: 2400 });
    for (const [i, p] of list.entries()) {
      setBusy(list.length > 1 ? `上傳中 ${i + 1}/${list.length}` : "上傳中");
      try {
        const { photo } = await upload<{ photo: Photo }>(url, p.file);
        const now = peek<Data>(url);
        if (now) put(url, { ...now, items: [...now.items, photo] });
      } catch (e) {
        say(e);
        break;
      } finally {
        p.forget();
      }
    }
    setBusy("");
  };
  const clip = () =>
    void sendClip(url, setBusy)
      .then((photo) => {
        const now = peek<Data>(url);
        if (photo && now) put(url, { ...now, items: [...now.items, photo] });
      })
      .catch((e: unknown) => flashText(e instanceof RequestError ? errorText(e) : e instanceof Error ? e.message : errorText(e), "bad"))
      .finally(() => setBusy(""));
  const move = (i: number, to: number) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(i, 1));
    void mutate<Data>(url, (d) => ({ ...d, items: next }), () => api("PUT", `${url}/order`, { ids: next.map((p) => p.id) })).catch(say);
  };
  const drop = (pid: string) =>
    void mutate<Data, { undo: UndoInfo }>(url, (d) => ({ ...d, items: d.items.filter((p) => p.id !== pid) }), () => api("DELETE", `${url}/${pid}`))
      .then((r) => undoBar(r.undo, () => refresh(url)))
      .catch(say);
  return (
    <View style={{ gap: sp(8) }}>
      <CardGrid min={104} gap={10}>
        {items.map((p, i) => (
          <View key={p.id} style={{ borderRadius: 12, overflow: "hidden" }}>
            <Img {...fromPic(p.pic)} w={140} ratio={1} />
            {p.video ? (
              <View style={{ position: "absolute", left: 6, bottom: 6 }}>
                <Pill label="短片" tone="solid" />
              </View>
            ) : null}
            <View style={{ position: "absolute", right: 2, top: 2, borderRadius: 99, backgroundColor: "rgba(0,0,0,0.5)" }}>
              <Menu
                color={c.textOnAccent}
                label={`第 ${i + 1} 張照片的更多動作`}
                items={[
                  i ? { label: "排到最前面", icon: "image-outline", onPress: () => move(i, 0) } : null,
                  i ? { label: "往前一格", icon: "arrow-back", onPress: () => move(i, i - 1) } : null,
                  i < items.length - 1 ? { label: "往後一格", icon: "arrow-forward", onPress: () => move(i, i + 1) } : null,
                  { label: "刪除這張", icon: "trash-outline", danger: true, onPress: () => drop(p.id) },
                ]}
              />
            </View>
          </View>
        ))}
        <Press label="加照片" disabled={!!busy} onPress={() => void add()} style={{ aspectRatio: 1, borderRadius: 12, borderWidth: 2, borderStyle: "dashed", borderColor: c.accent, alignItems: "center", justifyContent: "center", gap: 4 }}>
          {busy ? <LoadingRow size={28} /> : <Icon name="add" size={30} color={c.accentText} />}
          <Text variant="caption" tone="accent" bold center>
            {busy || "加照片"}
          </Text>
        </Press>
      </CardGrid>
      <Button size="small" variant="secondary" icon="videocam-outline" label="加短片（60 秒內）" disabled={!!busy} onPress={clip} />
    </View>
  );
}
