import * as DocumentPicker from "expo-document-picker";
import { useState } from "react";
import { View } from "react-native";
import { api, type CourseDetail } from "@/api/client";
import { uploadPickedAudio } from "@/features/admin/audio-upload";
import { AUDIO_EXT, audioType } from "@/features/uploads/file-rules";
import { space } from "@/theme/tokens";
import { AppText, Button, NoticeBox } from "@/ui";
import { UploadProgress } from "@/features/uploads/upload-progress";

/**
 * App 版「上傳檔案」：目前只支援音檔（m4a、mp3…）——上傳後建立成線上播放的音檔教材（杜杜龍 2026-12-04，與網頁版同一個後端流程）。
 * 圖片與文件請用網頁版或貼雲端連結。一次可選多個音檔，依檔名由大到小處理（新教材放最上面，做完 01 在最上面）。
 */
export function FileUploadModule({ courseId, onUploaded, onBusyChange }: { courseId: string; onUploaded: (detail: CourseDetail, hadErrors: boolean) => void; onBusyChange?: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState<{ label: string; pct: number | null; detail?: string } | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const pick = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: "audio/*", copyToCacheDirectory: true, multiple: true });
    if (picked.canceled || !picked.assets?.length) return;
    const assets = [...picked.assets].sort((a, b) => b.name.localeCompare(a.name, "zh-Hant", { numeric: true }));
    setBusy(true);
    onBusyChange?.(true);
    setErrors([]);
    const bad: string[] = [];
    let done = false;
    try {
      for (let i = 0; i < assets.length; i++) {
        const a = assets[i]!;
        if (!AUDIO_EXT.test(a.name)) {
          bad.push(`「${a.name}」：這不是支援的音檔格式`);
          continue;
        }
        const label = `上傳中（${i + 1}／${assets.length}）：${a.name}`;
        setProg({ label, pct: 0 });
        try {
          const file: Blob = a.file ?? (await (await fetch(a.uri)).blob());
          const { id } = await api<{ id: string }>("POST", `/admin/courses/${courseId}/material-audio?name=${encodeURIComponent(a.name)}`);
          await uploadPickedAudio(id, { file, name: a.name, contentType: audioType(a.name, a.mimeType || file.type || ""), uri: a.uri }, (p) => setProg({ label, pct: Math.round(p * 100), detail: `${((a.size ?? file.size) / 1024 ** 2).toFixed(1)} MB` }));
          done = true;
        } catch (e) {
          bad.push(`「${a.name}」：${(e as Error).message}`);
        }
      }
    } finally {
      setBusy(false);
      onBusyChange?.(false);
      setProg(null);
      setErrors(bad);
    }
    if (done) {
      const d = await api<CourseDetail>("GET", `/courses/${courseId}`).catch(() => null);
      if (d) onUploaded(d, bad.length > 0);
    }
  };
  return (
    <View style={{ gap: space.sm }}>
      <Button variant="secondary" icon="musical-notes-outline" label="選擇音檔（m4a、mp3…）" onPress={pick} disabled={busy} fullWidth />
      {prog ? <UploadProgress label={prog.label} pct={prog.pct} detail={prog.detail} /> : null}
      {errors.map((e, i) => (
        <AppText key={i} variant="caption" tone="danger">
          {e}
        </AppText>
      ))}
      <NoticeBox text="App 版目前只能上傳音檔；圖片、文件請用網頁版，或貼上雲端連結。" />
    </View>
  );
}
