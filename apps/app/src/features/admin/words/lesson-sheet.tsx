/** 某一支影片的標籤：看 AI 從哪一句讀到的，加一個、拿掉一個、請 AI 重新讀。按了就生效，五秒內可以復原。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, ErrorLine, Field, flashText, IconButton, SkeletonRows, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import { clock } from "@shared/time.ts";
import { cleanWord, type LessonWords } from "@shared/words.ts";
import { WORDS } from "./part.ts";

const BASIS = { "": "AI 還沒讀過這一支", title: "AI 看標題讀的，逐字稿做好後會自動再讀一次", tr: "AI 看過逐字稿讀的" };

export default function LessonSheet({ id, onClose }: { id: string; onClose: () => void }) {
  const { c, sp, sz } = useTheme();
  const path = `${WORDS}/lessons/${id}`;
  const { data, error, reload } = useApi<LessonWords>(path, { fresh: 0 });
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "edit" | "read">("");
  const send = async (kind: "edit" | "read", ask: () => Promise<LessonWords & { undo: UndoInfo }>) => {
    if (busy) return;
    setBusy(kind);
    try {
      const { undo, ...next } = await ask();
      put(path, next);
      undoBar(undo, () => refresh(path, WORDS));
      void refresh(WORDS, "/admin/audience");
      setText("");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy("");
  };
  const edit = (b: { add?: string; drop?: string; locked?: boolean }) => void send("edit", () => api("PUT", path, b));
  const w = cleanWord(text);
  return (
    <BottomSheet tall title={data?.title ?? "影片的標籤"} subtitle={data ? `${data.course.title}${data.used > 1 ? `・這一支放在 ${data.used} 門課，會一起改` : ""}` : undefined} onClose={onClose}>
      {error ? <ErrorLine message={error} onRetry={reload} /> : null}
      {!data ? (
        error ? null : <SkeletonRows count={4} />
      ) : (
        <>
          <View style={{ gap: sp(8) }}>
            <Text bold>關鍵字</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
              {data.words.map((x) => (
                <View key={x.word} style={{ flexDirection: "row", alignItems: "center", backgroundColor: c.accentSoft, borderRadius: 12, paddingLeft: sp(12), minHeight: sz(42) }}>
                  <Text bold tone="accent">
                    {x.word}
                  </Text>
                  <IconButton icon="close" label={`拿掉「${x.word}」`} color={c.accentText} disabled={!!busy} onPress={() => edit({ drop: x.word })} />
                </View>
              ))}
              {data.words.length ? null : <Text tone="muted">還沒有關鍵字</Text>}
            </View>
            <Field value={text} onChange={setText} placeholder="加一個，例如：淨水" max={24} onEnter={() => w && edit({ add: w })} right={<Button size="small" label="加上" disabled={!w || !!busy} onPress={() => edit({ add: w })} />} />
          </View>
          {data.words.some((x) => x.quote) ? (
            <View style={{ gap: sp(10) }}>
              <Text bold>AI 從哪裡讀到的</Text>
              {data.words.filter((x) => x.quote).map((x) => (
                <View key={x.word} style={{ gap: 2, borderLeftWidth: 3, borderLeftColor: c.accentSoft, paddingLeft: sp(12) }}>
                  <Text variant="caption" tone="muted">
                    {x.word}
                    {x.sec === null ? "" : `・${clock(x.sec)}`}
                  </Text>
                  <Text variant="callout">「{x.quote}」</Text>
                </View>
              ))}
            </View>
          ) : null}
          {data.tags.length ? (
            <View style={{ gap: sp(4) }}>
              <Text bold>跟著課程來的標籤</Text>
              <Text tone="muted">{data.tags.map((t) => t.label).join("、")}</Text>
              <Text variant="caption" tone="muted">
                品牌、分類、系列要到課程編輯裡改。
              </Text>
            </View>
          ) : null}
          <SwitchRow label="不要再讓 AI 改" sub={data.locked ? "你改過這一支，AI 不會再動它" : BASIS[data.basis]} value={data.locked} onChange={(locked) => edit({ locked })} />
          <Button fullWidth variant="secondary" icon="sparkles" label={busy === "read" ? "AI 正在讀…" : "請 AI 重新讀一次"} loading={busy === "read"} disabled={!!busy} onPress={() => void send("read", () => api("POST", `${path}/read`))} />
        </>
      )}
    </BottomSheet>
  );
}
