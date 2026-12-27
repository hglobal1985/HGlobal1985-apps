/** 雲端檔案的摘要：逐字稿做好以後 AI 自動寫一段重點；看得到檔案的人都看得到，主人可以自己改。 */
import { useState } from "react";
import { View } from "react-native";
import { api, put, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, copyText, EditSheet, EmptyState, ErrorView, Field, LoadingRow, Text } from "@kit/ui";
import { type Speech, speechBusy, SUMMARY_MAX } from "@shared/speech.ts";
import { speechPath } from "./part.ts";

export default function SpeechSummary({ id }: { id: string }) {
  const { sp } = useTheme();
  const path = speechPath({ kind: "file", id });
  const { data: s, fail, loading, reload } = useApi<Speech>(path);
  // 正在轉的時候每 15 秒看一次；沒在看就停。
  useApi<Speech>(speechBusy(s?.state) ? path : null, { poll: 15 });
  const [edit, setEdit] = useState(false);
  if (!s) return loading ? <LoadingRow /> : <ErrorView fail={fail} onRetry={reload} compact />;
  const mine = s.can.edit && s.state === "done";
  return (
    <View style={{ gap: sp(12) }}>
      {s.summary ? (
        <>
          <Text style={{ lineHeight: sp(30) }} selectable>{s.summary}</Text>
          <Text variant="callout" tone="muted">AI 聽完內容整理的重點</Text>
          <View style={{ flexDirection: "row", gap: sp(8) }}>
            <Button size="small" variant="secondary" icon="copy-outline" label="複製" onPress={() => copyText(s.summary, "已複製摘要")} />
            {mine ? <Button size="small" variant="secondary" icon="ph-pencil-simple-bold" label="改摘要" onPress={() => setEdit(true)} /> : null}
          </View>
        </>
      ) : (
        <EmptyState compact icon="ph-sparkle" title={say(s)} body={s.state === "done" ? undefined : "逐字稿做好以後，AI 會自動寫一段重點。"} action={mine ? <Button size="small" variant="secondary" icon="ph-pencil-simple-bold" label="自己寫" onPress={() => setEdit(true)} /> : undefined} />
      )}
      {edit ? <Sheet path={path} was={s.summary} onClose={() => setEdit(false)} /> : null}
    </View>
  );
}
const say = (s: Speech): string => (s.state === "done" ? "AI 正在寫重點，等一下再回來看" : speechBusy(s.state) ? "正在把聲音轉成文字" : "還沒有摘要");

function Sheet({ path, was, onClose }: { path: string; was: string; onClose: () => void }) {
  const [v, setV] = useState(was);
  const save = async (): Promise<void> => put(path, await api<Speech>("PUT", `${path}/summary`, { text: v }));
  return (
    <EditSheet title={was ? "改摘要" : "自己寫摘要"} dirty={v.trim() !== was} why={was && !v.trim() ? "不可以是空白" : undefined} onSave={save} onClose={onClose}>
      <Field label="重點" value={v} onChange={setV} multiline rows={7} max={SUMMARY_MAX} />
    </EditSheet>
  );
}
