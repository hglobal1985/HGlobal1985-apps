/** 舊版本：每一次發布都留著（90 天）。點一版先看長什麼樣子，再決定要不要恢復；恢復是存成新的一版，不會蓋掉歷史。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi, useMore } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, ErrorView, flashText, fromPic, Img, SheetRow, SkeletonRows, Text, undoBar, useSheetDismiss } from "@kit/ui";
import type { OldVersion, Published, Version } from "@shared/studio-api.ts";
import { groupsOf } from "@shared/studio.ts";
import { agoText, twStamp } from "@shared/time.ts";
import { blockName } from "./actions.ts";
import { useDesk } from "./desk.ts";
import { TextCover } from "./head.tsx";
import { Hint } from "./parts.tsx";
import { coursePic } from "./pics.ts";
import { stale } from "./publish.ts";
import { Thumb } from "./thumb.tsx";

export default function VersionsSheet({ onClose }: { onClose: () => void }) {
  const desk = useDesk();
  const { items, loading, fail, reload, more, loadingMore } = useMore<Version>(`/studio/courses/${desk.id}/versions`, { fresh: 0 });
  const [look, setLook] = useState<Version | null>(null);
  return (
    <BottomSheet title="舊版本" subtitle="每一次發布都留著，90 天內都看得到、也可以恢復" tall onClose={onClose}>
      {items.map((v) => (
        <SheetRow key={v.ver} icon={v.now ? "ph-check-circle-fill" : "ph-clock-counter-clockwise-bold"} title={v.at ? `${agoText(v.at)}${v.by ? `・${v.by}` : ""}` : v.note} subtitle={v.at ? [v.now ? "現在的樣子" : v.note, v.lines.slice(0, 2).join("；") + (v.lines.length > 2 ? `…等 ${v.lines.length} 項` : "")].filter(Boolean).join("｜") : undefined} chevron={!v.now} onPress={v.now ? undefined : () => setLook(v)} />
      ))}
      {loading ? <SkeletonRows /> : fail ? <ErrorView fail={fail} onRetry={reload} compact /> : null}
      {more || loadingMore ? <Button variant="secondary" label="看更早的" loading={loadingMore} onPress={more ?? undefined} /> : null}
      {look ? <Look v={look} onClose={() => setLook(null)} onBack={onClose} /> : null}
    </BottomSheet>
  );
}

function Look({ v, onClose, onBack }: { v: Version; onClose: () => void; onBack: () => void }) {
  const desk = useDesk();
  const { data, fail, reload } = useApi<OldVersion>(`/studio/courses/${desk.id}/versions/${v.ver}`);
  return (
    <BottomSheet title={v.at ? twStamp(v.at) : "最早的樣子"} subtitle={v.at ? [v.by, v.note].filter(Boolean).join("・") : undefined} tall onClose={onClose} footer={data ? <Restore ver={v.ver} onDone={onBack} /> : undefined}>
      {v.lines.length ? <Text variant="callout">那一次改了：{v.lines.join("；")}</Text> : null}
      {data ? <Old x={data} /> : fail ? <ErrorView fail={fail} onRetry={reload} compact /> : <SkeletonRows />}
    </BottomSheet>
  );
}
/** 那一版的樣子：封面、名稱、每一筆教材（和網站上同一個順序）。 */
function Old({ x }: { x: OldVersion }) {
  const { c, sp } = useTheme();
  const { doc, media } = x;
  return (
    <View style={{ gap: sp(10) }}>
      <Img {...fromPic(coursePic(doc.course, null))} w={420} ratio={16 / 9} radius={16} fallback={<TextCover title={doc.course.title} w={420} />} />
      <Text variant="title">{doc.course.title}</Text>
      {x.missing ? <Hint>有 {x.missing} 個圖片或檔案已經永久刪除，恢復之後那幾個會是空的。</Hint> : null}
      {groupsOf(doc.order).map((g) => (
        <View key={g.block} style={{ gap: sp(6) }}>
          {g.block ? <Text variant="headline">{blockName(doc, g.block)}</Text> : null}
          {g.lessons.map((id) => {
            const l = doc.lessons[id];
            return l ? (
              <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: sp(10), padding: sp(8), borderRadius: 14, backgroundColor: c.background }}>
                <Thumb lesson={l} media={l.media ? media[l.media] : undefined} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text lines={2}>{l.title || "沒有標題"}</Text>
                  {l.people.length ? (
                    <Text variant="caption" tone="muted" lines={1}>
                      {l.people.map((p) => p.name).join("、")}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null;
          })}
        </View>
      ))}
    </View>
  );
}
function Restore({ ver, onDone }: { ver: number; onDone: () => void }) {
  const desk = useDesk();
  const close = useSheetDismiss();
  const dirty = Object.keys(desk.edits()).length > 0;
  const [busy, setBusy] = useState(false);
  const restore = async () => {
    setBusy(true);
    try {
      const r = await api<Published & { missing: number }>("POST", `/studio/courses/${desk.id}/restore`, { ver });
      desk.settle(r.course, r.course.doc);
      desk.forget();
      stale(desk.id);
      close(onDone);
      if (r.undo) undoBar(r.undo, () => (stale(desk.id), desk.reload()));
      else flashText("和現在一樣，不用恢復", "plain");
    } catch (e) {
      flashText(errorText(e), "bad");
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 6 }}>
      {dirty ? <Hint>你還有沒發布的修改，恢復之後會一起不見。</Hint> : null}
      <Button fullWidth label="恢復成這一版" loading={busy} onPress={() => void restore()} />
    </View>
  );
}
